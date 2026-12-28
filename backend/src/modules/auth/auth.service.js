import crypto from 'crypto';
import {
  Dependencies,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../database/prisma.service';
import { UsersService } from '../users/users.service';
import { OrganizationsService } from '../organizations/organizations.service';
import {
  generateSecureToken,
  hashToken,
  verifyPassword,
} from '../../common/utils/crypto.util';
import {
  AUTH_COOKIE_PATH,
  LOCKOUT_DURATION_MINUTES,
  MAX_FAILED_LOGIN_ATTEMPTS,
  REFRESH_TOKEN_PATTERN,
  SESSION_REVOKE_REASONS,
  parseDurationToMs,
} from './auth.constants';

const GENERIC_AUTH_ERROR = 'Invalid email or password.';

function sanitizeMetadata(meta = {}) {
  const userAgent =
    typeof meta.userAgent === 'string' && meta.userAgent.trim().length > 0
      ? meta.userAgent.trim().slice(0, 512)
      : null;
  const ipAddress =
    typeof meta.ipAddress === 'string' && meta.ipAddress.trim().length > 0
      ? meta.ipAddress.trim().slice(0, 45)
      : null;

  return { userAgent, ipAddress };
}

function safeRole(role) {
  return {
    id: role.id,
    name: role.name,
    slug: role.slug,
    description: role.description ?? null,
    permissions: role.permissions ?? {},
    isSystem: Boolean(role.isSystem),
  };
}

@Injectable()
@Dependencies(PrismaService, UsersService, OrganizationsService, JwtService, ConfigService)
export class AuthService {
  constructor(prismaService, usersService, organizationsService, jwtService, configService) {
    this.prisma = prismaService;
    this.usersService = usersService;
    this.organizationsService = organizationsService;
    this.jwtService = jwtService;
    this.configService = configService;
  }

  /**
   * Validates that required JWT and token-hashing configuration values are set.
   * Throws safe configuration errors without ever exposing secret values.
   */
  getAuthRuntimeConfig() {
    const accessSecret = this.configService.get('jwt.accessSecret');
    const accessExpiresIn = this.configService.get('jwt.accessExpiresIn');
    const refreshExpiresIn = this.configService.get('jwt.refreshExpiresIn');
    const issuer = this.configService.get('jwt.issuer');
    const audience = this.configService.get('jwt.audience');
    const tokenHashSecret = this.configService.get('security.tokenHashSecret');

    if (!accessSecret) {
      throw new InternalServerErrorException(
        'Authentication is not configured: JWT_ACCESS_SECRET is missing.',
      );
    }
    if (!tokenHashSecret) {
      throw new InternalServerErrorException(
        'Authentication is not configured: TOKEN_HASH_SECRET is missing.',
      );
    }
    if (!accessExpiresIn || !refreshExpiresIn) {
      throw new InternalServerErrorException(
        'Authentication token TTL configuration is missing.',
      );
    }

    let refreshTtlMs;
    try {
      parseDurationToMs(accessExpiresIn, 'JWT_ACCESS_EXPIRES_IN');
      refreshTtlMs = parseDurationToMs(refreshExpiresIn, 'JWT_REFRESH_EXPIRES_IN');
    } catch (error) {
      throw new InternalServerErrorException(error.message);
    }

    return {
      accessSecret,
      accessExpiresIn,
      refreshExpiresIn,
      refreshTtlMs,
      issuer,
      audience,
    };
  }

  getRefreshCookieConfig() {
    const name = this.configService.get('cookies.name') || 'refresh_token';
    const sameSite = (this.configService.get('cookies.sameSite') || 'lax').toLowerCase();
    const secure = Boolean(this.configService.get('cookies.secure'));
    const domain = this.configService.get('cookies.domain');

    if (sameSite === 'none' && !secure) {
      throw new InternalServerErrorException(
        'Insecure cookie configuration: COOKIE_SECURE must be true when COOKIE_SAME_SITE is "none".',
      );
    }

    const baseOptions = {
      httpOnly: true,
      secure,
      sameSite,
      path: AUTH_COOKIE_PATH,
    };

    if (domain) {
      baseOptions.domain = domain;
    }

    return { name, baseOptions };
  }

  getAllowedOrigins() {
    const frontendUrl = this.configService.get('frontendUrl') || '';
    return frontendUrl
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean);
  }

  /**
   * Protects cookie-authenticated endpoints (refresh/logout) against CSRF.
   * Rejects mismatched Origin headers and requires an allowlisted Origin or Referer
   * when COOKIE_SAME_SITE is "none".
   */
  verifyCookieRequestOrigin(request) {
    const sameSite = (this.configService.get('cookies.sameSite') || 'lax').toLowerCase();
    const allowedOrigins = this.getAllowedOrigins();
    const originHeader = request?.headers?.origin;
    const refererHeader = request?.headers?.referer;

    if (originHeader) {
      if (!allowedOrigins.includes(originHeader)) {
        throw new ForbiddenException('Invalid request origin.');
      }
      return;
    }

    if (sameSite === 'none') {
      if (refererHeader) {
        try {
          const refererOrigin = new URL(refererHeader).origin;
          if (allowedOrigins.includes(refererOrigin)) {
            return;
          }
        } catch {
          throw new ForbiddenException('Invalid request origin.');
        }
      }
      throw new ForbiddenException('Request origin verification is required.');
    }
  }

  setRefreshCookie(res, refreshToken, refreshExpiresAt) {
    const { name, baseOptions } = this.getRefreshCookieConfig();
    const maxAge = Math.max(0, refreshExpiresAt.getTime() - Date.now());
    res.cookie(name, refreshToken, {
      ...baseOptions,
      maxAge,
    });
  }

  clearRefreshCookie(res) {
    const { name, baseOptions } = this.getRefreshCookieConfig();
    res.clearCookie(name, baseOptions);
  }

  extractRefreshCookie(request) {
    const { name } = this.getRefreshCookieConfig();
    const token = request?.cookies?.[name];
    return typeof token === 'string' && token.length > 0 ? token : null;
  }

  async signAccessToken(authConfig, { userId, sessionId, organizationId }) {
    return this.jwtService.signAsync(
      {
        sub: userId,
        sessionId,
        organizationId,
      },
      {
        secret: authConfig.accessSecret,
        expiresIn: authConfig.accessExpiresIn,
        issuer: authConfig.issuer,
        audience: authConfig.audience,
      },
    );
  }

  /**
   * Registers a new global User, creates their first Organization, seeds the four
   * organization-specific system roles, assigns the owner role, and creates the
   * initial Session — all inside a single atomic Prisma transaction.
   */
  async register(dto, meta = {}) {
    const authConfig = this.getAuthRuntimeConfig();
    this.getRefreshCookieConfig();

    const { userAgent, ipAddress } = sanitizeMetadata(meta);
    const refreshToken = generateSecureToken();
    const refreshTokenHash = hashToken(refreshToken);
    const tokenFamilyId = crypto.randomUUID();
    const now = new Date();
    const refreshExpiresAt = new Date(now.getTime() + authConfig.refreshTtlMs);

    const { user, organization, role, membership, session } = await this.prisma.$transaction(
      async (tx) => {
        const createdUser = await this.usersService.createUser(tx, {
          email: dto.email,
          password: dto.password,
          firstName: dto.firstName,
          lastName: dto.lastName,
        });

        const createdOrg = await this.organizationsService.createOrganization(tx, {
          name: dto.organizationName,
          timezone: dto.timezone,
        });

        const { roles } = await this.organizationsService.createDefaultRoles(
          tx,
          createdOrg.id,
        );

        const ownerRole = roles.owner;
        if (!ownerRole || ownerRole.organizationId !== createdOrg.id) {
          throw new InternalServerErrorException('Failed to initialize organization owner role.');
        }

        const createdMembership = await tx.organizationMember.create({
          data: {
            organizationId: createdOrg.id,
            userId: createdUser.id,
            roleId: ownerRole.id,
            status: 'ACTIVE',
            joinedAt: now,
          },
          select: {
            id: true,
            status: true,
            joinedAt: true,
          },
        });

        const createdSession = await tx.session.create({
          data: {
            userId: createdUser.id,
            organizationId: createdOrg.id,
            refreshTokenHash,
            tokenFamilyId,
            userAgent,
            ipAddress,
            lastUsedAt: now,
            expiresAt: refreshExpiresAt,
          },
          select: {
            id: true,
            expiresAt: true,
          },
        });

        return {
          user: createdUser,
          organization: createdOrg,
          role: safeRole(ownerRole),
          membership: createdMembership,
          session: createdSession,
        };
      },
    );

    const accessToken = await this.signAccessToken(authConfig, {
      userId: user.id,
      sessionId: session.id,
      organizationId: organization.id,
    });

    return {
      accessToken,
      expiresIn: authConfig.accessExpiresIn,
      user,
      organization,
      membership: {
        id: membership.id,
        status: membership.status,
        joinedAt: membership.joinedAt,
        role,
      },
      refreshToken,
      refreshExpiresAt: session.expiresAt,
    };
  }

  /**
   * Authenticates a user with email/password, tracks failed attempts and lockout,
   * verifies organization membership, and handles multi-organization selection.
   */
  async login(dto, meta = {}) {
    const authConfig = this.getAuthRuntimeConfig();
    this.getRefreshCookieConfig();

    const user = await this.usersService.findUserForAuthByEmail(this.prisma, dto.email);

    if (!user || user.deletedAt !== null || user.status !== 'ACTIVE') {
      throw new UnauthorizedException(GENERIC_AUTH_ERROR);
    }

    const now = new Date();
    if (user.lockedUntil && user.lockedUntil > now) {
      throw new UnauthorizedException(
        'Account is temporarily locked due to repeated failed login attempts. Please try again later.',
      );
    }

    const passwordValid = await verifyPassword(user.passwordHash, dto.password);
    if (!passwordValid) {
      const nextAttempts = (user.failedLoginAttempts || 0) + 1;
      const shouldLock = nextAttempts >= MAX_FAILED_LOGIN_ATTEMPTS;

      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: nextAttempts,
          lockedUntil: shouldLock
            ? new Date(now.getTime() + LOCKOUT_DURATION_MINUTES * 60 * 1000)
            : user.lockedUntil,
        },
      });

      throw new UnauthorizedException(GENERIC_AUTH_ERROR);
    }

    let selectedMembership;
    if (dto.organizationId) {
      selectedMembership = await this.organizationsService.verifyActiveMembership(
        this.prisma,
        user.id,
        dto.organizationId,
      );
    } else {
      const activeMemberships = await this.prisma.organizationMember.findMany({
        where: {
          userId: user.id,
          status: 'ACTIVE',
          organization: {
            status: 'ACTIVE',
            deletedAt: null,
          },
        },
        select: {
          organizationId: true,
          organization: {
            select: {
              id: true,
              name: true,
              slug: true,
              planTier: true,
              timezone: true,
            },
          },
          role: {
            select: {
              id: true,
              organizationId: true,
              name: true,
              slug: true,
            },
          },
        },
        orderBy: {
          createdAt: 'asc',
        },
      });

      const validMemberships = activeMemberships.filter(
        (m) => m.role && m.role.organizationId === m.organizationId,
      );

      if (validMemberships.length === 0) {
        throw new ForbiddenException('No active organization membership found for this user.');
      }

      if (validMemberships.length > 1) {
        await this.prisma.user.update({
          where: { id: user.id },
          data: {
            failedLoginAttempts: 0,
            lockedUntil: null,
            lastLoginAt: now,
          },
        });

        return {
          requiresOrganizationSelection: true,
          organizations: validMemberships.map((m) => ({
            id: m.organization.id,
            name: m.organization.name,
            slug: m.organization.slug,
            planTier: m.organization.planTier,
            timezone: m.organization.timezone,
            role: {
              id: m.role.id,
              name: m.role.name,
              slug: m.role.slug,
            },
          })),
        };
      }

      selectedMembership = await this.organizationsService.verifyActiveMembership(
        this.prisma,
        user.id,
        validMemberships[0].organizationId,
      );
    }

    const { userAgent, ipAddress } = sanitizeMetadata(meta);
    const refreshToken = generateSecureToken();
    const refreshTokenHash = hashToken(refreshToken);
    const tokenFamilyId = crypto.randomUUID();
    const refreshExpiresAt = new Date(now.getTime() + authConfig.refreshTtlMs);

    const session = await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: 0,
          lockedUntil: null,
          lastLoginAt: now,
        },
      });

      return tx.session.create({
        data: {
          userId: user.id,
          organizationId: selectedMembership.organization.id,
          refreshTokenHash,
          tokenFamilyId,
          userAgent,
          ipAddress,
          lastUsedAt: now,
          expiresAt: refreshExpiresAt,
        },
        select: {
          id: true,
          expiresAt: true,
        },
      });
    });

    const accessToken = await this.signAccessToken(authConfig, {
      userId: user.id,
      sessionId: session.id,
      organizationId: selectedMembership.organization.id,
    });

    return {
      requiresOrganizationSelection: false,
      accessToken,
      expiresIn: authConfig.accessExpiresIn,
      user: this.usersService.getSafeUserProfile({ ...user, lastLoginAt: now }),
      organization: selectedMembership.organization,
      membership: {
        id: selectedMembership.membershipId,
        status: selectedMembership.status,
        joinedAt: selectedMembership.joinedAt,
        role: safeRole(selectedMembership.role),
      },
      refreshToken,
      refreshExpiresAt: session.expiresAt,
    };
  }

  /**
   * Rotates a refresh token atomically with replay/reuse detection.
   * Reusing a previously rotated token revokes the entire token family.
   */
  async refresh(rawRefreshToken, meta = {}) {
    const authConfig = this.getAuthRuntimeConfig();

    if (
      typeof rawRefreshToken !== 'string' ||
      !REFRESH_TOKEN_PATTERN.test(rawRefreshToken)
    ) {
      throw new UnauthorizedException('Invalid refresh token.');
    }

    const incomingHash = hashToken(rawRefreshToken);
    const now = new Date();

    const existingSession = await this.prisma.session.findUnique({
      where: { refreshTokenHash: incomingHash },
      select: {
        id: true,
        userId: true,
        organizationId: true,
        refreshTokenHash: true,
        tokenFamilyId: true,
        expiresAt: true,
        revokedAt: true,
      },
    });

    if (!existingSession) {
      throw new UnauthorizedException('Invalid refresh token.');
    }

    if (existingSession.revokedAt !== null) {
      await this.prisma.session.updateMany({
        where: {
          tokenFamilyId: existingSession.tokenFamilyId,
          revokedAt: null,
        },
        data: {
          revokedAt: now,
          revokedReason: SESSION_REVOKE_REASONS.TOKEN_REUSE_DETECTED,
        },
      });
      throw new UnauthorizedException('Refresh token reuse detected. Please sign in again.');
    }

    if (existingSession.expiresAt <= now) {
      await this.prisma.session.updateMany({
        where: {
          id: existingSession.id,
          revokedAt: null,
        },
        data: {
          revokedAt: now,
          revokedReason: SESSION_REVOKE_REASONS.EXPIRED,
        },
      });
      throw new UnauthorizedException('Refresh token expired. Please sign in again.');
    }

    let membership;
    try {
      membership = await this.organizationsService.verifyActiveMembership(
        this.prisma,
        existingSession.userId,
        existingSession.organizationId,
      );
    } catch {
      await this.prisma.session.updateMany({
        where: {
          id: existingSession.id,
          revokedAt: null,
        },
        data: {
          revokedAt: now,
          revokedReason: SESSION_REVOKE_REASONS.USER_REVOKED,
        },
      });
      throw new UnauthorizedException('Active organization membership is required.');
    }

    const { userAgent, ipAddress } = sanitizeMetadata(meta);
    const newRefreshToken = generateSecureToken();
    const newRefreshTokenHash = hashToken(newRefreshToken);
    const newExpiresAt = new Date(now.getTime() + authConfig.refreshTtlMs);

    const newSession = await this.prisma.$transaction(async (tx) => {
      const rotationResult = await tx.session.updateMany({
        where: {
          id: existingSession.id,
          revokedAt: null,
          refreshTokenHash: incomingHash,
        },
        data: {
          revokedAt: now,
          revokedReason: SESSION_REVOKE_REASONS.TOKEN_ROTATED,
          lastUsedAt: now,
        },
      });

      if (rotationResult.count !== 1) {
        await tx.session.updateMany({
          where: {
            tokenFamilyId: existingSession.tokenFamilyId,
            revokedAt: null,
          },
          data: {
            revokedAt: now,
            revokedReason: SESSION_REVOKE_REASONS.TOKEN_REUSE_DETECTED,
          },
        });
        return null;
      }

      return tx.session.create({
        data: {
          userId: existingSession.userId,
          organizationId: existingSession.organizationId,
          refreshTokenHash: newRefreshTokenHash,
          tokenFamilyId: existingSession.tokenFamilyId,
          userAgent,
          ipAddress,
          lastUsedAt: now,
          expiresAt: newExpiresAt,
        },
        select: {
          id: true,
          expiresAt: true,
        },
      });
    });

    if (!newSession) {
      throw new UnauthorizedException('Refresh token reuse detected. Please sign in again.');
    }

    const accessToken = await this.signAccessToken(authConfig, {
      userId: membership.user.id,
      sessionId: newSession.id,
      organizationId: membership.organization.id,
    });

    return {
      accessToken,
      expiresIn: authConfig.accessExpiresIn,
      user: membership.user,
      organization: membership.organization,
      membership: {
        id: membership.membershipId,
        status: membership.status,
        joinedAt: membership.joinedAt,
        role: safeRole(membership.role),
      },
      refreshToken: newRefreshToken,
      refreshExpiresAt: newSession.expiresAt,
    };
  }

  /**
   * Safely revokes the current session represented by the refresh cookie.
   * Succeeds idempotently if the session is missing, expired, or already revoked.
   */
  async logout(rawRefreshToken) {
    if (
      typeof rawRefreshToken === 'string' &&
      REFRESH_TOKEN_PATTERN.test(rawRefreshToken) &&
      this.configService.get('security.tokenHashSecret')
    ) {
      const refreshTokenHash = hashToken(rawRefreshToken);
      await this.prisma.session.updateMany({
        where: {
          refreshTokenHash,
          revokedAt: null,
        },
        data: {
          revokedAt: new Date(),
          revokedReason: SESSION_REVOKE_REASONS.LOGOUT,
        },
      });
    }

    return { loggedOut: true };
  }

  /**
   * Revokes all active sessions belonging to the authenticated user.
   */
  async logoutAll(userId) {
    const result = await this.prisma.session.updateMany({
      where: {
        userId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
        revokedReason: SESSION_REVOKE_REASONS.LOGOUT_ALL,
      },
    });

    return {
      loggedOutAll: true,
      revokedSessions: result.count,
    };
  }

  /**
   * Returns sanitized profile, active organization, and role/permissions context.
   */
  getMe(authContext) {
    return {
      user: authContext.profile,
      organization: authContext.organization,
      membership: {
        id: authContext.membershipId,
        status: authContext.membershipStatus,
        joinedAt: authContext.joinedAt,
        role: safeRole(authContext.role),
      },
    };
  }

  /**
   * Lists the authenticated user's active, unexpired sessions with safe metadata only.
   * Never exposes refreshTokenHash or tokenFamilyId.
   */
  async listActiveSessions(userId, currentSessionId) {
    const sessions = await this.prisma.session.findMany({
      where: {
        userId,
        revokedAt: null,
        expiresAt: {
          gt: new Date(),
        },
      },
      orderBy: [{ lastUsedAt: 'desc' }, { createdAt: 'desc' }],
      select: {
        id: true,
        organizationId: true,
        userAgent: true,
        ipAddress: true,
        createdAt: true,
        lastUsedAt: true,
        expiresAt: true,
        organization: {
          select: {
            id: true,
            name: true,
            slug: true,
          },
        },
      },
    });

    return sessions.map((session) => ({
      id: session.id,
      isCurrent: session.id === currentSessionId,
      organization: session.organization,
      userAgent: session.userAgent,
      ipAddress: session.ipAddress,
      createdAt: session.createdAt,
      lastUsedAt: session.lastUsedAt,
      expiresAt: session.expiresAt,
    }));
  }

  /**
   * Revokes a specific session owned strictly by the authenticated user.
   */
  async revokeSession(userId, sessionId) {
    const session = await this.prisma.session.findUnique({
      where: { id: sessionId },
      select: {
        id: true,
        userId: true,
        revokedAt: true,
      },
    });

    if (!session) {
      throw new NotFoundException('Session not found.');
    }

    if (session.userId !== userId) {
      throw new ForbiddenException('You do not have permission to revoke this session.');
    }

    if (session.revokedAt !== null) {
      return {
        revoked: true,
        sessionId: session.id,
        alreadyRevoked: true,
      };
    }

    await this.prisma.session.updateMany({
      where: {
        id: session.id,
        userId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
        revokedReason: SESSION_REVOKE_REASONS.USER_REVOKED,
      },
    });

    return {
      revoked: true,
      sessionId: session.id,
      alreadyRevoked: false,
    };
  }
}
