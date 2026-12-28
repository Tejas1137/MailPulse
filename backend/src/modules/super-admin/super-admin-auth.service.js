import crypto from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Dependencies,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import jwt from 'jsonwebtoken';
import { PrismaService } from '../../database/prisma.service';
import {
  generateSecureToken,
  hashToken,
  verifyPassword,
} from '../../common/utils/crypto.util';
import {
  PLATFORM_ACCESS_TTL,
  PLATFORM_COOKIE_PATH,
  PLATFORM_CSRF_COOKIE,
  PLATFORM_JWT_AUDIENCE,
  PLATFORM_JWT_ISSUER,
  PLATFORM_LOCKOUT_MS,
  PLATFORM_MAX_FAILED_LOGINS,
  PLATFORM_REFRESH_COOKIE,
  PLATFORM_REFRESH_TTL_MS,
  PLATFORM_ROLE_PERMISSIONS,
  PLATFORM_TOKEN_TYPE,
  redactSensitiveObject,
  resolvePlatformJwtSecret,
  timingSafeEqualStrings,
} from './super-admin.constants';
import {
  decryptMfaSecret,
  encryptMfaSecret,
  findUnusedRecoveryCodeIndex,
  generateRecoveryCodes,
  generateTotpEnrollment,
  hashMfaChallengeToken,
  MFA_CHALLENGE_MAX_ATTEMPTS,
  MFA_CHALLENGE_TTL_MS,
  resolveMfaEncryptionKey,
  verifyTotpCode,
} from './super-admin-mfa.util';

function sanitizeAdmin(admin) {
  if (!admin) return null;
  return {
    id: admin.id,
    email: admin.email,
    firstName: admin.firstName,
    lastName: admin.lastName,
    role: admin.role,
    status: admin.status,
    mfaEnabled: Boolean(admin.mfaEnabled),
    mfaStatus: admin.mfaEnabled ? 'ENABLED' : 'DISABLED',
    mfaEnrolledAt: admin.mfaEnrolledAt || null,
    lastLoginAt: admin.lastLoginAt || null,
    permissions: PLATFORM_ROLE_PERMISSIONS[admin.role] || [],
  };
}

function getReqMeta(req) {
  const ip =
    (typeof req?.headers?.['x-forwarded-for'] === 'string'
      ? req.headers['x-forwarded-for'].split(',')[0].trim()
      : null) ||
    req?.ip ||
    req?.socket?.remoteAddress ||
    null;
  const ua = typeof req?.headers?.['user-agent'] === 'string' ? req.headers['user-agent'].slice(0, 500) : null;
  return { ipAddress: ip ? String(ip).slice(0, 64) : null, userAgent: ua };
}

@Injectable()
@Dependencies(PrismaService, ConfigService)
export class SuperAdminAuthService {
  constructor(prismaService, configService) {
    this.prisma = prismaService;
    this.configService = configService;
  }

  _signAccessToken(admin, sessionId) {
    const secret = resolvePlatformJwtSecret(this.configService);
    return jwt.sign(
      {
        sub: admin.id,
        role: admin.role,
        sessionId,
        tokenType: PLATFORM_TOKEN_TYPE,
      },
      secret,
      {
        expiresIn: PLATFORM_ACCESS_TTL,
        issuer: PLATFORM_JWT_ISSUER,
        audience: PLATFORM_JWT_AUDIENCE,
        algorithm: 'HS256',
      },
    );
  }

  _setAuthCookies(res, rawRefreshToken, csrfToken) {
    const isProd = this.configService.get('env') === 'production';
    const secure = Boolean(this.configService.get('cookies.secure') ?? isProd);
    const sameSite = this.configService.get('cookies.sameSite') || 'lax';

    res.cookie(PLATFORM_REFRESH_COOKIE, rawRefreshToken, {
      httpOnly: true,
      secure,
      sameSite,
      path: PLATFORM_COOKIE_PATH,
      maxAge: PLATFORM_REFRESH_TTL_MS,
    });
    res.cookie(PLATFORM_CSRF_COOKIE, csrfToken, {
      httpOnly: false,
      secure,
      sameSite,
      path: '/',
      maxAge: PLATFORM_REFRESH_TTL_MS,
    });
  }

  _clearAuthCookies(res) {
    res.clearCookie(PLATFORM_REFRESH_COOKIE, { path: PLATFORM_COOKIE_PATH });
    res.clearCookie(PLATFORM_CSRF_COOKIE, { path: '/' });
  }

  verifyCsrf(req) {
    const cookieToken = req?.cookies?.[PLATFORM_CSRF_COOKIE];
    const headerToken = req?.headers?.['x-platform-csrf'];
    if (!cookieToken || !headerToken || !timingSafeEqualStrings(String(cookieToken), String(headerToken))) {
      throw new ForbiddenException({
        code: 'CSRF_TOKEN_INVALID',
        message: 'Invalid or missing CSRF verification token.',
      });
    }
  }

  async logAudit({ platformAdminId = null, action, targetType, targetId = null, reason = null, req = null, metadata = null }) {
    if (!this.prisma?.platformAdminAuditLog?.create) return;
    const meta = req ? getReqMeta(req) : { ipAddress: null, userAgent: null };
    await this.prisma.platformAdminAuditLog
      .create({
        data: {
          platformAdminId,
          action,
          targetType,
          targetId: targetId ? String(targetId).slice(0, 120) : null,
          reason: reason ? String(reason).slice(0, 500) : null,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          metadata: metadata ? redactSensitiveObject(metadata) : undefined,
        },
      })
      .catch(() => null);
  }

  async _issueSessionAndTokens(admin, req, res, now = new Date()) {
    const rawRefresh = generateSecureToken(48);
    const refreshTokenHash = hashToken(rawRefresh);
    const tokenFamilyId = crypto.randomUUID();
    const csrfToken = generateSecureToken(32);
    const reqMeta = getReqMeta(req);

    const session = await this.prisma.$transaction(async (tx) => {
      await tx.platformAdmin.update({
        where: { id: admin.id },
        data: {
          failedLoginAttempts: 0,
          lockedUntil: null,
          lastLoginAt: now,
        },
      });
      return tx.platformAdminSession.create({
        data: {
          platformAdminId: admin.id,
          refreshTokenHash,
          tokenFamilyId,
          ipAddress: reqMeta.ipAddress,
          userAgent: reqMeta.userAgent,
          expiresAt: new Date(now.getTime() + PLATFORM_REFRESH_TTL_MS),
          lastUsedAt: now,
        },
      });
    });

    const accessToken = this._signAccessToken(admin, session.id);
    this._setAuthCookies(res, rawRefresh, csrfToken);

    return {
      accessToken,
      csrfToken,
      admin: sanitizeAdmin(admin),
      sessionId: session.id,
    };
  }

  async login(dto, req, res) {
    const email = String(dto.email || '').trim().toLowerCase();
    const password = String(dto.password || '');
    const now = new Date();
    const reqMeta = getReqMeta(req);

    const admin = await this.prisma.platformAdmin.findUnique({ where: { email } });
    if (!admin) {
      await this.logAudit({
        action: 'SUPER_ADMIN_LOGIN_FAILED',
        targetType: 'platform_admin',
        reason: 'Account not found',
        req,
        metadata: { email },
      });
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password.',
      });
    }

    if (admin.lockedUntil && new Date(admin.lockedUntil) > now) {
      await this.logAudit({
        platformAdminId: admin.id,
        action: 'SUPER_ADMIN_LOGIN_BLOCKED_LOCKED',
        targetType: 'platform_admin',
        targetId: admin.id,
        reason: 'Account temporarily locked',
        req,
      });
      throw new UnauthorizedException({
        code: 'ACCOUNT_LOCKED',
        message: 'Account is temporarily locked due to repeated failed login attempts. Try again later.',
      });
    }

    if (admin.status !== 'ACTIVE') {
      await this.logAudit({
        platformAdminId: admin.id,
        action: 'SUPER_ADMIN_LOGIN_BLOCKED_SUSPENDED',
        targetType: 'platform_admin',
        targetId: admin.id,
        reason: 'Account suspended',
        req,
      });
      throw new ForbiddenException({
        code: 'PLATFORM_ADMIN_SUSPENDED',
        message: 'This platform administrator account has been suspended.',
      });
    }

    const valid = await verifyPassword(admin.passwordHash, password);
    if (!valid) {
      const nextAttempts = (admin.failedLoginAttempts || 0) + 1;
      const shouldLock = nextAttempts >= PLATFORM_MAX_FAILED_LOGINS;
      await this.prisma.platformAdmin.update({
        where: { id: admin.id },
        data: {
          failedLoginAttempts: shouldLock ? 0 : nextAttempts,
          lockedUntil: shouldLock ? new Date(now.getTime() + PLATFORM_LOCKOUT_MS) : null,
        },
      });
      await this.logAudit({
        platformAdminId: admin.id,
        action: shouldLock ? 'SUPER_ADMIN_LOGIN_LOCKED' : 'SUPER_ADMIN_LOGIN_FAILED',
        targetType: 'platform_admin',
        targetId: admin.id,
        reason: shouldLock ? 'Max failed login attempts reached' : 'Invalid password',
        req,
        metadata: { attempts: nextAttempts },
      });
      throw new UnauthorizedException({
        code: shouldLock ? 'ACCOUNT_LOCKED' : 'INVALID_CREDENTIALS',
        message: shouldLock
          ? 'Account locked for 15 minutes due to repeated failed login attempts.'
          : 'Invalid email or password.',
      });
    }

    // If MFA is enabled, NEVER issue an access/refresh token yet!
    // Create a short-lived, single-use, hashed MFA challenge.
    if (admin.mfaEnabled) {
      const mfaKey = resolveMfaEncryptionKey(this.configService);
      const rawChallenge = generateSecureToken(40);
      const challengeHash = hashMfaChallengeToken(rawChallenge, mfaKey);
      const expiresAt = new Date(now.getTime() + MFA_CHALLENGE_TTL_MS);

      await this.prisma.$transaction(async (tx) => {
        await tx.platformAdmin.update({
          where: { id: admin.id },
          data: { failedLoginAttempts: 0, lockedUntil: null },
        });
        await tx.platformAdminMfaChallenge.create({
          data: {
            platformAdminId: admin.id,
            challengeTokenHash: challengeHash,
            attemptCount: 0,
            maxAttempts: MFA_CHALLENGE_MAX_ATTEMPTS,
            expiresAt,
            ipAddress: reqMeta.ipAddress,
            userAgent: reqMeta.userAgent,
          },
        });
      });

      await this.logAudit({
        platformAdminId: admin.id,
        action: 'SUPER_ADMIN_MFA_CHALLENGE_ISSUED',
        targetType: 'platform_admin',
        targetId: admin.id,
        req,
      });

      return {
        mfaRequired: true,
        challengeToken: rawChallenge,
        expiresAt: expiresAt.toISOString(),
        message: 'Multi-factor verification required to complete sign-in.',
      };
    }

    const issued = await this._issueSessionAndTokens(admin, req, res, now);
    await this.logAudit({
      platformAdminId: admin.id,
      action: 'SUPER_ADMIN_LOGIN_SUCCEEDED',
      targetType: 'platform_admin_session',
      targetId: issued.sessionId,
      req,
      metadata: { mfaUsed: false },
    });

    return {
      mfaRequired: false,
      ...issued,
    };
  }

  /**
   * Completes MFA login challenge using EITHER a 6-digit TOTP code OR a single-use
   * recovery code. Enforces atomic single-use challenge consumption and atomic
   * recovery-code consumption under row lock so concurrent replays cannot succeed.
   */
  async verifyMfaChallenge(dto, req, res) {
    const mfaKey = resolveMfaEncryptionKey(this.configService);
    const challengeHash = hashMfaChallengeToken(dto.challengeToken, mfaKey);
    const now = new Date();

    const verificationResult = await this.prisma.$transaction(async (tx) => {
      const challenge = await tx.platformAdminMfaChallenge.findUnique({
        where: { challengeTokenHash: challengeHash },
      });

      if (!challenge) {
        return { ok: false, code: 'INVALID_MFA_CHALLENGE', message: 'Invalid MFA challenge.' };
      }
      if (challenge.consumedAt !== null) {
        return {
          ok: false,
          code: 'MFA_CHALLENGE_CONSUMED',
          message: 'This MFA challenge has already been used.',
          adminId: challenge.platformAdminId,
        };
      }
      if (new Date(challenge.expiresAt) <= now) {
        await tx.platformAdminMfaChallenge.updateMany({
          where: { id: challenge.id, consumedAt: null },
          data: { consumedAt: now },
        });
        return {
          ok: false,
          code: 'MFA_CHALLENGE_EXPIRED',
          message: 'MFA challenge has expired. Please sign in again.',
          adminId: challenge.platformAdminId,
        };
      }
      if (challenge.attemptCount >= challenge.maxAttempts) {
        await tx.platformAdminMfaChallenge.updateMany({
          where: { id: challenge.id, consumedAt: null },
          data: { consumedAt: now },
        });
        return {
          ok: false,
          code: 'MFA_CHALLENGE_LOCKED',
          message: 'Too many invalid MFA attempts. Please sign in again.',
          adminId: challenge.platformAdminId,
        };
      }

      // Locking read (`FOR UPDATE`) bypasses InnoDB REPEATABLE READ snapshot so
      // concurrent recovery-code replays ALWAYS observe the latest committed state!
      const lockedRows = await tx.$queryRaw(
        Prisma.sql`
          SELECT
            id, email, first_name AS firstName, last_name AS lastName, role, status,
            mfa_enabled AS mfaEnabled, mfa_secret_encrypted AS mfaSecretEncrypted,
            mfa_enrolled_at AS mfaEnrolledAt, last_login_at AS lastLoginAt,
            mfa_recovery_codes_hash AS mfaRecoveryCodesHash
          FROM platform_admins
          WHERE id = ${challenge.platformAdminId}
          FOR UPDATE
        `,
      );
      const admin = Array.isArray(lockedRows) ? lockedRows[0] : null;
      if (admin && typeof admin.mfaRecoveryCodesHash === 'string') {
        try {
          admin.mfaRecoveryCodesHash = JSON.parse(admin.mfaRecoveryCodesHash);
        } catch {
          admin.mfaRecoveryCodesHash = [];
        }
      }

      if (!admin || admin.status !== 'ACTIVE' || !admin.mfaEnabled || !admin.mfaSecretEncrypted) {
        return {
          ok: false,
          code: 'MFA_CHALLENGE_INVALID_STATE',
          message: 'MFA challenge cannot be completed for this account.',
          adminId: challenge.platformAdminId,
        };
      }

      let methodUsed = null;
      let validFactor = false;

      if (dto.code) {
        const plainSecret = decryptMfaSecret(admin.mfaSecretEncrypted, mfaKey);
        validFactor = verifyTotpCode(plainSecret, dto.code);
        methodUsed = 'TOTP';
      } else if (dto.recoveryCode) {
        const entries = Array.isArray(admin.mfaRecoveryCodesHash)
          ? [...admin.mfaRecoveryCodesHash]
          : [];
        const matchIdx = findUnusedRecoveryCodeIndex(entries, dto.recoveryCode, mfaKey);
        if (matchIdx >= 0) {
          entries[matchIdx] = { ...entries[matchIdx], usedAt: now.toISOString() };
          await tx.platformAdmin.update({
            where: { id: admin.id },
            data: { mfaRecoveryCodesHash: entries },
          });
          validFactor = true;
          methodUsed = 'RECOVERY_CODE';
        }
      }

      if (!validFactor) {
        const nextAttempts = challenge.attemptCount + 1;
        const exhausted = nextAttempts >= challenge.maxAttempts;
        await tx.platformAdminMfaChallenge.update({
          where: { id: challenge.id },
          data: {
            attemptCount: nextAttempts,
            ...(exhausted ? { consumedAt: now } : {}),
          },
        });
        return {
          ok: false,
          code: exhausted ? 'MFA_CHALLENGE_LOCKED' : 'INVALID_MFA_CODE',
          message: exhausted
            ? 'Too many invalid MFA attempts. Please sign in again.'
            : 'Invalid verification code.',
          adminId: admin.id,
          exhausted,
        };
      }

      // Atomic single-use consumption — guarantees ONLY ONE concurrent request can win!
      const consumed = await tx.platformAdminMfaChallenge.updateMany({
        where: {
          id: challenge.id,
          consumedAt: null,
          expiresAt: { gt: now },
        },
        data: { consumedAt: now },
      });
      if (consumed.count !== 1) {
        return {
          ok: false,
          code: 'MFA_CHALLENGE_CONSUMED',
          message: 'This MFA challenge has already been used.',
          adminId: admin.id,
        };
      }

      return { ok: true, admin, methodUsed };
    });

    if (!verificationResult.ok) {
      await this.logAudit({
        platformAdminId: verificationResult.adminId || null,
        action: 'SUPER_ADMIN_MFA_CHALLENGE_FAILED',
        targetType: 'platform_admin',
        targetId: verificationResult.adminId || null,
        reason: verificationResult.code,
        req,
      });
      throw new UnauthorizedException({
        code: verificationResult.code,
        message: verificationResult.message,
      });
    }

    const issued = await this._issueSessionAndTokens(verificationResult.admin, req, res, now);
    await this.logAudit({
      platformAdminId: verificationResult.admin.id,
      action: 'SUPER_ADMIN_LOGIN_SUCCEEDED',
      targetType: 'platform_admin_session',
      targetId: issued.sessionId,
      req,
      metadata: { mfaUsed: true, mfaMethod: verificationResult.methodUsed },
    });

    return {
      mfaRequired: false,
      mfaMethod: verificationResult.methodUsed,
      ...issued,
    };
  }

  async getMfaStatus(platformAdmin) {
    const admin = await this.prisma.platformAdmin.findUnique({
      where: { id: platformAdmin.id },
      select: {
        mfaEnabled: true,
        mfaEnrolledAt: true,
        mfaRecoveryCodesHash: true,
      },
    });
    if (!admin) throw new NotFoundException('Platform admin not found.');

    const entries = Array.isArray(admin.mfaRecoveryCodesHash) ? admin.mfaRecoveryCodesHash : [];
    const remainingRecoveryCodes = entries.filter((e) => e && !e.usedAt).length;

    let encryptionConfigured = false;
    try {
      resolveMfaEncryptionKey(this.configService);
      encryptionConfigured = true;
    } catch {
      encryptionConfigured = false;
    }

    return {
      mfaEnabled: Boolean(admin.mfaEnabled),
      mfaEnrolledAt: admin.mfaEnrolledAt || null,
      remainingRecoveryCodes,
      totalRecoveryCodes: entries.length,
      encryptionConfigured,
    };
  }

  async startMfaEnrollment(platformAdmin, dto, req) {
    const mfaKey = resolveMfaEncryptionKey(this.configService);
    const admin = await this.prisma.platformAdmin.findUnique({
      where: { id: platformAdmin.id },
    });
    if (!admin) throw new NotFoundException('Platform admin not found.');
    if (admin.mfaEnabled) {
      throw new ConflictException({
        code: 'MFA_ALREADY_ENABLED',
        message: 'MFA is already enabled on this account. Disable it first to re-enroll.',
      });
    }

    const passwordOk = await verifyPassword(admin.passwordHash, dto.currentPassword);
    if (!passwordOk) {
      await this.logAudit({
        platformAdminId: admin.id,
        action: 'SUPER_ADMIN_MFA_ENROLL_PASSWORD_FAILED',
        targetType: 'platform_admin',
        targetId: admin.id,
        req,
      });
      throw new UnauthorizedException({
        code: 'INVALID_PASSWORD',
        message: 'Current password is incorrect.',
      });
    }

    const enrollment = await generateTotpEnrollment(admin.email);
    const encryptedPending = encryptMfaSecret(enrollment.secretBase32, mfaKey);

    await this.prisma.platformAdmin.update({
      where: { id: admin.id },
      data: { mfaPendingSecretEncrypted: encryptedPending },
    });

    await this.logAudit({
      platformAdminId: admin.id,
      action: 'SUPER_ADMIN_MFA_ENROLLMENT_STARTED',
      targetType: 'platform_admin',
      targetId: admin.id,
      req,
    });

    // Returned strictly once for QR/manual setup; NEVER stored in plaintext or logged.
    return {
      qrCodeDataUrl: enrollment.qrCodeDataUrl,
      manualSecret: enrollment.secretBase32,
      issuer: enrollment.issuer,
      digits: enrollment.digits,
      period: enrollment.period,
      message: 'Scan the QR code in your authenticator app and enter the 6-digit code to enable MFA.',
    };
  }

  async confirmMfaEnrollment(platformAdmin, dto, req, res) {
    const mfaKey = resolveMfaEncryptionKey(this.configService);
    const admin = await this.prisma.platformAdmin.findUnique({
      where: { id: platformAdmin.id },
    });
    if (!admin) throw new NotFoundException('Platform admin not found.');
    if (admin.mfaEnabled) {
      throw new ConflictException({
        code: 'MFA_ALREADY_ENABLED',
        message: 'MFA is already enabled.',
      });
    }
    if (!admin.mfaPendingSecretEncrypted) {
      throw new BadRequestException({
        code: 'MFA_ENROLLMENT_NOT_STARTED',
        message: 'Start MFA enrollment before confirming a verification code.',
      });
    }

    const plainSecret = decryptMfaSecret(admin.mfaPendingSecretEncrypted, mfaKey);
    if (!verifyTotpCode(plainSecret, dto.code)) {
      await this.logAudit({
        platformAdminId: admin.id,
        action: 'SUPER_ADMIN_MFA_CONFIRM_FAILED',
        targetType: 'platform_admin',
        targetId: admin.id,
        req,
      });
      throw new UnauthorizedException({
        code: 'INVALID_MFA_CODE',
        message: 'Invalid 6-digit authenticator code.',
      });
    }

    const now = new Date();
    const { plainCodes, hashedEntries } = generateRecoveryCodes(mfaKey);

    // Promote pending secret -> active secret, revoke ALL existing sessions, rotate fresh session!
    const updatedAdmin = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.platformAdmin.update({
        where: { id: admin.id },
        data: {
          mfaEnabled: true,
          mfaSecretEncrypted: admin.mfaPendingSecretEncrypted,
          mfaPendingSecretEncrypted: null,
          mfaEnrolledAt: now,
          mfaRecoveryCodesHash: hashedEntries,
        },
      });
      await tx.platformAdminSession.updateMany({
        where: { platformAdminId: admin.id, revokedAt: null },
        data: { revokedAt: now, revokedReason: 'MFA_ENABLED_ROTATED' },
      });
      return updated;
    });

    const rotated = await this._issueSessionAndTokens(updatedAdmin, req, res, now);
    await this.logAudit({
      platformAdminId: admin.id,
      action: 'SUPER_ADMIN_MFA_ENABLED',
      targetType: 'platform_admin',
      targetId: admin.id,
      req,
      metadata: { recoveryCodesIssued: plainCodes.length, sessionsRotated: true },
    });

    // Recovery codes displayed ONLY ONCE in this response!
    return {
      mfaEnabled: true,
      recoveryCodes: plainCodes,
      ...rotated,
      warning:
        'Save these recovery codes securely now. They will NOT be shown again and each code works only once.',
    };
  }

  async regenerateRecoveryCodes(platformAdmin, dto, req) {
    const mfaKey = resolveMfaEncryptionKey(this.configService);
    const admin = await this.prisma.platformAdmin.findUnique({
      where: { id: platformAdmin.id },
    });
    if (!admin) throw new NotFoundException('Platform admin not found.');
    if (!admin.mfaEnabled || !admin.mfaSecretEncrypted) {
      throw new BadRequestException('MFA must be enabled to regenerate recovery codes.');
    }

    const passwordOk = await verifyPassword(admin.passwordHash, dto.currentPassword);
    if (!passwordOk) {
      throw new UnauthorizedException({
        code: 'INVALID_PASSWORD',
        message: 'Current password is incorrect.',
      });
    }

    const plainSecret = decryptMfaSecret(admin.mfaSecretEncrypted, mfaKey);
    if (!verifyTotpCode(plainSecret, dto.code)) {
      throw new UnauthorizedException({
        code: 'INVALID_MFA_CODE',
        message: 'Invalid 6-digit authenticator code.',
      });
    }

    const { plainCodes, hashedEntries } = generateRecoveryCodes(mfaKey);
    const now = new Date();

    await this.prisma.$transaction(async (tx) => {
      await tx.platformAdmin.update({
        where: { id: admin.id },
        data: { mfaRecoveryCodesHash: hashedEntries },
      });
      await tx.platformAdminSession.updateMany({
        where: {
          platformAdminId: admin.id,
          revokedAt: null,
          NOT: { id: platformAdmin.sessionId },
        },
        data: { revokedAt: now, revokedReason: 'MFA_RECOVERY_REGENERATED' },
      });
    });

    await this.logAudit({
      platformAdminId: admin.id,
      action: 'SUPER_ADMIN_MFA_RECOVERY_REGENERATED',
      targetType: 'platform_admin',
      targetId: admin.id,
      req,
      metadata: { newCodesCount: plainCodes.length },
    });

    return {
      recoveryCodes: plainCodes,
      warning: 'All previous recovery codes have been invalidated. Store these new codes securely now.',
    };
  }

  async disableMfa(platformAdmin, dto, req) {
    const mfaKey = resolveMfaEncryptionKey(this.configService);
    const now = new Date();

    const result = await this.prisma.$transaction(async (tx) => {
      // Locking read (`FOR UPDATE`) bypasses stale MVCC snapshot under concurrency
      const lockedRows = await tx.$queryRaw(
        Prisma.sql`
          SELECT
            id, password_hash AS passwordHash, mfa_enabled AS mfaEnabled,
            mfa_secret_encrypted AS mfaSecretEncrypted,
            mfa_recovery_codes_hash AS mfaRecoveryCodesHash
          FROM platform_admins
          WHERE id = ${platformAdmin.id}
          FOR UPDATE
        `,
      );
      const admin = Array.isArray(lockedRows) ? lockedRows[0] : null;
      if (admin && typeof admin.mfaRecoveryCodesHash === 'string') {
        try {
          admin.mfaRecoveryCodesHash = JSON.parse(admin.mfaRecoveryCodesHash);
        } catch {
          admin.mfaRecoveryCodesHash = [];
        }
      }
      if (!admin) throw new NotFoundException('Platform admin not found.');
      if (!admin.mfaEnabled || !admin.mfaSecretEncrypted) {
        throw new BadRequestException('MFA is not currently enabled.');
      }

      const passwordOk = await verifyPassword(admin.passwordHash, dto.currentPassword);
      if (!passwordOk) {
        return { ok: false, code: 'INVALID_PASSWORD', message: 'Current password is incorrect.' };
      }

      let verified = false;
      if (dto.code) {
        const plainSecret = decryptMfaSecret(admin.mfaSecretEncrypted, mfaKey);
        verified = verifyTotpCode(plainSecret, dto.code);
      } else if (dto.recoveryCode) {
        const entries = Array.isArray(admin.mfaRecoveryCodesHash) ? admin.mfaRecoveryCodesHash : [];
        verified = findUnusedRecoveryCodeIndex(entries, dto.recoveryCode, mfaKey) >= 0;
      }

      if (!verified) {
        return { ok: false, code: 'INVALID_MFA_CODE', message: 'Invalid authenticator or recovery code.' };
      }

      await tx.platformAdmin.update({
        where: { id: admin.id },
        data: {
          mfaEnabled: false,
          mfaSecretEncrypted: null,
          mfaPendingSecretEncrypted: null,
          mfaEnrolledAt: null,
          mfaRecoveryCodesHash: Prisma.DbNull,
        },
      });
      await tx.platformAdminSession.updateMany({
        where: {
          platformAdminId: admin.id,
          revokedAt: null,
          NOT: { id: platformAdmin.sessionId },
        },
        data: { revokedAt: now, revokedReason: 'MFA_DISABLED' },
      });
      return { ok: true };
    });

    if (!result.ok) {
      throw new UnauthorizedException({ code: result.code, message: result.message });
    }

    await this.logAudit({
      platformAdminId: platformAdmin.id,
      action: 'SUPER_ADMIN_MFA_DISABLED',
      targetType: 'platform_admin',
      targetId: platformAdmin.id,
      req,
    });

    return { mfaEnabled: false };
  }

  async refresh(req, res) {
    this.verifyCsrf(req);
    const rawRefresh = req?.cookies?.[PLATFORM_REFRESH_COOKIE];
    if (!rawRefresh) {
      throw new UnauthorizedException({
        code: 'REFRESH_TOKEN_MISSING',
        message: 'Platform refresh session not found.',
      });
    }

    const incomingHash = hashToken(rawRefresh);
    const now = new Date();
    const existing = await this.prisma.platformAdminSession.findUnique({
      where: { refreshTokenHash: incomingHash },
      include: { platformAdmin: true },
    });

    if (!existing) {
      this._clearAuthCookies(res);
      throw new UnauthorizedException({
        code: 'INVALID_REFRESH_TOKEN',
        message: 'Invalid platform refresh session.',
      });
    }

    if (existing.revokedAt !== null) {
      await this.prisma.platformAdminSession.updateMany({
        where: { tokenFamilyId: existing.tokenFamilyId, revokedAt: null },
        data: { revokedAt: now, revokedReason: 'REPLAY_DETECTED' },
      });
      this._clearAuthCookies(res);
      await this.logAudit({
        platformAdminId: existing.platformAdminId,
        action: 'SUPER_ADMIN_REFRESH_REPLAY_DETECTED',
        targetType: 'platform_admin_session',
        targetId: existing.id,
        reason: 'Rotated or revoked refresh token reused; token family revoked.',
        req,
        metadata: { tokenFamilyId: existing.tokenFamilyId },
      });
      throw new UnauthorizedException({
        code: 'REFRESH_REPLAY_DETECTED',
        message: 'Session invalidated for security reasons. Please sign in again.',
      });
    }

    if (new Date(existing.expiresAt) <= now) {
      await this.prisma.platformAdminSession.update({
        where: { id: existing.id },
        data: { revokedAt: now, revokedReason: 'EXPIRED' },
      });
      this._clearAuthCookies(res);
      throw new UnauthorizedException({
        code: 'REFRESH_EXPIRED',
        message: 'Session expired. Please sign in again.',
      });
    }

    if (!existing.platformAdmin || existing.platformAdmin.status !== 'ACTIVE') {
      await this.prisma.platformAdminSession.update({
        where: { id: existing.id },
        data: { revokedAt: now, revokedReason: 'ADMIN_SUSPENDED' },
      });
      this._clearAuthCookies(res);
      throw new ForbiddenException({
        code: 'PLATFORM_ADMIN_SUSPENDED',
        message: 'Platform administrator account is suspended.',
      });
    }

    const nextRawRefresh = generateSecureToken(48);
    const nextHash = hashToken(nextRawRefresh);
    const nextCsrf = generateSecureToken(32);
    const reqMeta = getReqMeta(req);

    const newSession = await this.prisma.$transaction(async (tx) => {
      const revoked = await tx.platformAdminSession.updateMany({
        where: { id: existing.id, revokedAt: null },
        data: { revokedAt: now, revokedReason: 'ROTATED' },
      });
      if (revoked.count === 0) {
        throw new UnauthorizedException('Session already rotated.');
      }
      return tx.platformAdminSession.create({
        data: {
          platformAdminId: existing.platformAdminId,
          refreshTokenHash: nextHash,
          tokenFamilyId: existing.tokenFamilyId,
          ipAddress: reqMeta.ipAddress,
          userAgent: reqMeta.userAgent,
          expiresAt: new Date(now.getTime() + PLATFORM_REFRESH_TTL_MS),
          lastUsedAt: now,
        },
      });
    });

    const accessToken = this._signAccessToken(existing.platformAdmin, newSession.id);
    this._setAuthCookies(res, nextRawRefresh, nextCsrf);

    return {
      accessToken,
      csrfToken: nextCsrf,
      admin: sanitizeAdmin(existing.platformAdmin),
      sessionId: newSession.id,
    };
  }

  async logout(req, res) {
    const rawRefresh = req?.cookies?.[PLATFORM_REFRESH_COOKIE];
    if (rawRefresh) {
      this.verifyCsrf(req);
      const tokenHash = hashToken(rawRefresh);
      const session = await this.prisma.platformAdminSession.findUnique({
        where: { refreshTokenHash: tokenHash },
      });
      if (session && session.revokedAt === null) {
        await this.prisma.platformAdminSession.update({
          where: { id: session.id },
          data: { revokedAt: new Date(), revokedReason: 'LOGOUT' },
        });
        await this.logAudit({
          platformAdminId: session.platformAdminId,
          action: 'SUPER_ADMIN_LOGOUT',
          targetType: 'platform_admin_session',
          targetId: session.id,
          req,
        });
      }
    }
    this._clearAuthCookies(res);
    return { loggedOut: true };
  }

  async logoutAll(platformAdmin, req, res) {
    const now = new Date();
    const resCount = await this.prisma.platformAdminSession.updateMany({
      where: { platformAdminId: platformAdmin.id, revokedAt: null },
      data: { revokedAt: now, revokedReason: 'LOGOUT_ALL' },
    });
    this._clearAuthCookies(res);
    await this.logAudit({
      platformAdminId: platformAdmin.id,
      action: 'SUPER_ADMIN_LOGOUT_ALL',
      targetType: 'platform_admin',
      targetId: platformAdmin.id,
      req,
      metadata: { sessionsRevoked: resCount.count },
    });
    return { sessionsRevoked: resCount.count };
  }

  async getMe(platformAdmin) {
    const admin = await this.prisma.platformAdmin.findUnique({
      where: { id: platformAdmin.id },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        role: true,
        status: true,
        mfaEnabled: true,
        mfaEnrolledAt: true,
        lastLoginAt: true,
      },
    });
    if (!admin) throw new NotFoundException('Platform admin not found.');
    return sanitizeAdmin(admin);
  }

  async listSessions(platformAdmin) {
    const rows = await this.prisma.platformAdminSession.findMany({
      where: { platformAdminId: platformAdmin.id },
      orderBy: [{ createdAt: 'desc' }],
      take: 50,
      select: {
        id: true,
        ipAddress: true,
        userAgent: true,
        expiresAt: true,
        lastUsedAt: true,
        revokedAt: true,
        revokedReason: true,
        createdAt: true,
      },
    });
    return rows.map((r) => ({
      ...r,
      current: r.id === platformAdmin.sessionId,
      active: r.revokedAt === null && new Date(r.expiresAt) > new Date(),
    }));
  }

  async revokeSession(platformAdmin, sessionId, req) {
    const existing = await this.prisma.platformAdminSession.findFirst({
      where: { id: sessionId, platformAdminId: platformAdmin.id },
    });
    if (!existing) throw new NotFoundException('Session not found.');
    if (existing.revokedAt === null) {
      await this.prisma.platformAdminSession.update({
        where: { id: existing.id },
        data: { revokedAt: new Date(), revokedReason: 'MANUAL_REVOKE' },
      });
      await this.logAudit({
        platformAdminId: platformAdmin.id,
        action: 'SUPER_ADMIN_SESSION_REVOKED',
        targetType: 'platform_admin_session',
        targetId: existing.id,
        req,
      });
    }
    return { revoked: true, sessionId: existing.id };
  }
}
