import crypto from 'crypto';
import {
  BadRequestException,
  ConflictException,
  Dependencies,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../database/prisma.service';
import { TransactionalEmailService } from '../../common/email/transactional-email.service';
import { generateSecureToken, hashToken } from '../../common/utils/crypto.util';
import { REFRESH_TOKEN_PATTERN } from '../auth/auth.constants';
import { UsersService } from '../users/users.service';
import { OrganizationsService } from './organizations.service';
import { EntitlementService } from '../billing/entitlement.service';
import { USAGE_METRICS } from '../billing/billing.constants';

const INVITATION_STATUS = Object.freeze({
  PENDING: 'PENDING',
  ACCEPTED: 'ACCEPTED',
  REVOKED: 'REVOKED',
  EXPIRED: 'EXPIRED',
});

function safeEqualHex(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string') {
    return false;
  }
  const leftBuf = Buffer.from(left, 'hex');
  const rightBuf = Buffer.from(right, 'hex');
  if (leftBuf.length === 0 || leftBuf.length !== rightBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(leftBuf, rightBuf);
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function sanitizeInvitation(invitation) {
  return {
    id: invitation.id,
    organizationId: invitation.organizationId,
    email: invitation.email,
    status: invitation.status,
    expiresAt: invitation.expiresAt,
    acceptedAt: invitation.acceptedAt ?? null,
    createdAt: invitation.createdAt,
    updatedAt: invitation.updatedAt,
    role: invitation.role
      ? {
          id: invitation.role.id,
          name: invitation.role.name,
          slug: invitation.role.slug,
          isSystem: Boolean(invitation.role.isSystem),
        }
      : null,
    invitedBy: invitation.invitedBy
      ? {
          id: invitation.invitedBy.id,
          email: invitation.invitedBy.email,
          firstName: invitation.invitedBy.firstName,
          lastName: invitation.invitedBy.lastName,
        }
      : null,
  };
}

@Injectable()
@Dependencies(
  PrismaService,
  ConfigService,
  UsersService,
  OrganizationsService,
  TransactionalEmailService,
  EntitlementService,
)
export class InvitationsService {
  constructor(
    prismaService,
    configService,
    usersService,
    organizationsService,
    transactionalEmailService,
    entitlementService = null,
  ) {
    this.prisma = prismaService;
    this.configService = configService;
    this.usersService = usersService;
    this.organizationsService = organizationsService;
    this.emailService = transactionalEmailService;
    this.entitlements = entitlementService;
  }

  ensureTokenHashConfigured() {
    if (!this.configService.get('security.tokenHashSecret')) {
      throw new InternalServerErrorException(
        'Authentication is not configured: TOKEN_HASH_SECRET is missing.',
      );
    }
  }

  getInvitationTtlMs() {
    const days = this.configService.get('authTokens.invitationTtlDays') || 7;
    return days * 24 * 60 * 60 * 1000;
  }

  assertSameOrganization(requestedOrgId, authenticatedOrgId) {
    if (!requestedOrgId || requestedOrgId !== authenticatedOrgId) {
      throw new ForbiddenException('Access to the requested organization is denied.');
    }
  }

  /**
   * Creates an organization invitation strictly inside the authenticated user's
   * verified organization. Never trusts client-supplied organizationId.
   */
  async createInvitation(requestedOrgId, authContext, dto) {
    this.ensureTokenHashConfigured();
    this.assertSameOrganization(requestedOrgId, authContext.organizationId);

    const organizationId = authContext.organizationId;
    const email = normalizeEmail(dto.email);
    const now = new Date();

    const role = await this.organizationsService.verifyRoleBelongsToOrganization(
      this.prisma,
      dto.roleId,
      organizationId,
    );

    const existingUser = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });

    if (existingUser) {
      const existingMember = await this.prisma.organizationMember.findUnique({
        where: {
          organizationId_userId: {
            organizationId,
            userId: existingUser.id,
          },
        },
        select: { id: true, status: true },
      });

      if (existingMember && existingMember.status === 'ACTIVE') {
        throw new ConflictException('This user is already an active member of the organization.');
      }
    }

    const rawToken = generateSecureToken();
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(now.getTime() + this.getInvitationTtlMs());

    const runInviteTx = async (tx) => {
      // Mark any expired pending invitations for this email as EXPIRED first.
      await tx.organizationInvitation.updateMany({
        where: {
          organizationId,
          email,
          status: INVITATION_STATUS.PENDING,
          expiresAt: { lte: now },
        },
        data: {
          status: INVITATION_STATUS.EXPIRED,
        },
      });

      const activeDuplicate = await tx.organizationInvitation.findFirst({
        where: {
          organizationId,
          email,
          status: INVITATION_STATUS.PENDING,
          expiresAt: { gt: now },
        },
        select: { id: true },
      });

      if (activeDuplicate) {
        throw new ConflictException(
          'A pending invitation already exists for this email address.',
        );
      }

      if (this.entitlements) {
        await this.entitlements.assertWithinLimit(organizationId, USAGE_METRICS.TEAM_MEMBERS, {
          increment: 1,
          db: tx,
        });
      }

      return tx.organizationInvitation.create({
        data: {
          organizationId,
          email,
          roleId: role.id,
          tokenHash,
          invitedByUserId: authContext.userId,
          status: INVITATION_STATUS.PENDING,
          expiresAt,
        },
        select: {
          id: true,
          organizationId: true,
          email: true,
          status: true,
          expiresAt: true,
          acceptedAt: true,
          createdAt: true,
          updatedAt: true,
          role: {
            select: {
              id: true,
              name: true,
              slug: true,
              isSystem: true,
            },
          },
          invitedBy: {
            select: {
              id: true,
              email: true,
              firstName: true,
              lastName: true,
            },
          },
        },
      });
    };

    const createdInvitation = this.entitlements
      ? await this.entitlements.runWithOrgLock(organizationId, runInviteTx)
      : await this.prisma.$transaction(runInviteTx);

    const inviterName = authContext.profile
      ? [authContext.profile.firstName, authContext.profile.lastName]
          .filter(Boolean)
          .join(' ')
          .trim() || null
      : null;

    const delivery = await this.emailService.sendOrganizationInvitation({
      to: email,
      organizationName: authContext.organization.name,
      inviterName,
      roleName: role.name,
      token: rawToken,
      expiresAt,
    });

    return {
      invitation: sanitizeInvitation(createdInvitation),
      deliveryConfigured: delivery.configured,
    };
  }

  /**
   * Lists invitations belonging strictly to the authenticated organization.
   */
  async listInvitations(requestedOrgId, authContext) {
    this.assertSameOrganization(requestedOrgId, authContext.organizationId);

    const invitations = await this.prisma.organizationInvitation.findMany({
      where: {
        organizationId: authContext.organizationId,
      },
      orderBy: {
        createdAt: 'desc',
      },
      select: {
        id: true,
        organizationId: true,
        email: true,
        status: true,
        expiresAt: true,
        acceptedAt: true,
        createdAt: true,
        updatedAt: true,
        role: {
          select: {
            id: true,
            name: true,
            slug: true,
            isSystem: true,
          },
        },
        invitedBy: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
          },
        },
      },
    });

    return invitations.map(sanitizeInvitation);
  }

  /**
   * Revokes a pending invitation strictly within the authenticated organization.
   */
  async revokeInvitation(requestedOrgId, invitationId, authContext) {
    this.assertSameOrganization(requestedOrgId, authContext.organizationId);

    const invitation = await this.prisma.organizationInvitation.findFirst({
      where: {
        id: invitationId,
        organizationId: authContext.organizationId,
      },
      select: {
        id: true,
        status: true,
      },
    });

    if (!invitation) {
      throw new NotFoundException('Invitation not found.');
    }

    if (invitation.status === INVITATION_STATUS.ACCEPTED) {
      throw new ConflictException('Cannot revoke an invitation that has already been accepted.');
    }

    if (invitation.status === INVITATION_STATUS.REVOKED) {
      return {
        revoked: true,
        invitationId: invitation.id,
        alreadyRevoked: true,
      };
    }

    await this.prisma.organizationInvitation.updateMany({
      where: {
        id: invitation.id,
        organizationId: authContext.organizationId,
        status: { in: [INVITATION_STATUS.PENDING, INVITATION_STATUS.EXPIRED] },
      },
      data: {
        status: INVITATION_STATUS.REVOKED,
      },
    });

    return {
      revoked: true,
      invitationId: invitation.id,
      alreadyRevoked: false,
    };
  }

  /**
   * Atomically accepts a pending, unexpired invitation token.
   * - Existing active users join without duplicating membership.
   * - New users MUST supply firstName, lastName, and a strong password; we never
   *   create an account with a random or unknown password.
   */
  async acceptInvitation(dto) {
    this.ensureTokenHashConfigured();

    if (typeof dto?.token !== 'string' || !REFRESH_TOKEN_PATTERN.test(dto.token)) {
      throw new BadRequestException('Invalid or expired invitation token.');
    }

    const incomingHash = hashToken(dto.token);
    const now = new Date();

    const invitation = await this.prisma.organizationInvitation.findUnique({
      where: { tokenHash: incomingHash },
      select: {
        id: true,
        organizationId: true,
        email: true,
        roleId: true,
        tokenHash: true,
        status: true,
        expiresAt: true,
        createdAt: true,
        organization: {
          select: {
            id: true,
            name: true,
            slug: true,
            status: true,
            deletedAt: true,
          },
        },
        role: {
          select: {
            id: true,
            organizationId: true,
            name: true,
            slug: true,
            isSystem: true,
          },
        },
      },
    });

    if (!invitation || !safeEqualHex(invitation.tokenHash, incomingHash)) {
      throw new BadRequestException('Invalid or expired invitation token.');
    }

    if (invitation.status !== INVITATION_STATUS.PENDING) {
      throw new BadRequestException('This invitation is no longer active.');
    }

    if (invitation.expiresAt <= now) {
      await this.prisma.organizationInvitation.updateMany({
        where: {
          id: invitation.id,
          status: INVITATION_STATUS.PENDING,
        },
        data: {
          status: INVITATION_STATUS.EXPIRED,
        },
      });
      throw new BadRequestException('This invitation has expired.');
    }

    if (
      !invitation.organization ||
      invitation.organization.status !== 'ACTIVE' ||
      invitation.organization.deletedAt !== null
    ) {
      throw new ForbiddenException('The target organization is not active.');
    }

    if (!invitation.role || invitation.role.organizationId !== invitation.organizationId) {
      throw new ForbiddenException('Invitation role does not belong to the target organization.');
    }

    const normalizedEmail = normalizeEmail(invitation.email);

    return this.prisma.$transaction(async (tx) => {
      // Atomically claim the invitation first to prevent concurrent replay.
      const claimed = await tx.organizationInvitation.updateMany({
        where: {
          id: invitation.id,
          status: INVITATION_STATUS.PENDING,
          expiresAt: { gt: now },
        },
        data: {
          status: INVITATION_STATUS.ACCEPTED,
          acceptedAt: now,
        },
      });

      if (claimed.count !== 1) {
        throw new BadRequestException('This invitation has already been used or expired.');
      }

      const existingUser = await tx.user.findUnique({
        where: { email: normalizedEmail },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          isEmailVerified: true,
          emailVerifiedAt: true,
          status: true,
          deletedAt: true,
          createdAt: true,
          updatedAt: true,
        },
      });

      let targetUser;
      let isNewUser = false;

      if (existingUser) {
        if (existingUser.status !== 'ACTIVE' || existingUser.deletedAt !== null) {
          throw new ForbiddenException('Your user account is not active.');
        }

        const existingMember = await tx.organizationMember.findUnique({
          where: {
            organizationId_userId: {
              organizationId: invitation.organizationId,
              userId: existingUser.id,
            },
          },
          select: {
            id: true,
            status: true,
            roleId: true,
          },
        });

        if (existingMember) {
          if (existingMember.status === 'ACTIVE') {
            return {
              accepted: true,
              alreadyMember: true,
              isNewUser: false,
              user: this.usersService.getSafeUserProfile(existingUser),
              organization: {
                id: invitation.organization.id,
                name: invitation.organization.name,
                slug: invitation.organization.slug,
              },
              role: {
                id: invitation.role.id,
                name: invitation.role.name,
                slug: invitation.role.slug,
              },
            };
          }

          throw new ConflictException(
            'Existing membership for this organization requires administrator review.',
          );
        }

        targetUser = this.usersService.getSafeUserProfile(existingUser);
      } else {
        if (!dto.firstName || !dto.lastName || !dto.password) {
          throw new BadRequestException(
            'New users must provide firstName, lastName, and a strong password to accept this invitation.',
          );
        }

        isNewUser = true;
        targetUser = await this.usersService.createUser(tx, {
          email: normalizedEmail,
          firstName: dto.firstName,
          lastName: dto.lastName,
          password: dto.password,
        });
      }

      const membership = await tx.organizationMember.create({
        data: {
          organizationId: invitation.organizationId,
          userId: targetUser.id,
          roleId: invitation.roleId,
          status: 'ACTIVE',
          invitedAt: invitation.createdAt,
          joinedAt: now,
        },
        select: {
          id: true,
          status: true,
          joinedAt: true,
        },
      });

      return {
        accepted: true,
        alreadyMember: false,
        isNewUser,
        user: targetUser,
        organization: {
          id: invitation.organization.id,
          name: invitation.organization.name,
          slug: invitation.organization.slug,
        },
        membership: {
          id: membership.id,
          status: membership.status,
          joinedAt: membership.joinedAt,
        },
        role: {
          id: invitation.role.id,
          name: invitation.role.name,
          slug: invitation.role.slug,
        },
      };
    });
  }
}
