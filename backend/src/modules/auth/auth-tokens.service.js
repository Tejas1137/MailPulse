import crypto from 'crypto';
import {
  BadRequestException,
  Dependencies,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../database/prisma.service';
import { TransactionalEmailService } from '../../common/email/transactional-email.service';
import {
  generateSecureToken,
  hashPassword,
  hashToken,
} from '../../common/utils/crypto.util';
import { REFRESH_TOKEN_PATTERN } from './auth.constants';

const EMAIL_VERIFY_GENERIC_MESSAGE =
  'If an eligible account exists for that email address, a verification email will be sent.';
const PASSWORD_RESET_GENERIC_MESSAGE =
  'If an eligible account exists for that email address, password reset instructions will be sent.';

const TOKEN_TYPES = Object.freeze({
  EMAIL_VERIFICATION: 'EMAIL_VERIFICATION',
  PASSWORD_RESET: 'PASSWORD_RESET',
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

@Injectable()
@Dependencies(PrismaService, ConfigService, TransactionalEmailService)
export class AuthTokensService {
  constructor(prismaService, configService, transactionalEmailService) {
    this.prisma = prismaService;
    this.configService = configService;
    this.emailService = transactionalEmailService;
  }

  ensureTokenHashConfigured() {
    if (!this.configService.get('security.tokenHashSecret')) {
      throw new InternalServerErrorException(
        'Authentication is not configured: TOKEN_HASH_SECRET is missing.',
      );
    }
  }

  getEmailVerifyTtlMs() {
    const hours = this.configService.get('authTokens.emailVerifyTtlHours') || 24;
    return hours * 60 * 60 * 1000;
  }

  getPasswordResetTtlMs() {
    const minutes = this.configService.get('authTokens.passwordResetTtlMinutes') || 30;
    return minutes * 60 * 1000;
  }

  /**
   * Issues a new single-use EMAIL_VERIFICATION token without revealing account existence.
   * Invalidates any previous unused verification tokens for the user.
   */
  async requestEmailVerification(email) {
    this.ensureTokenHashConfigured();
    const normalizedEmail = normalizeEmail(email);

    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: {
        id: true,
        email: true,
        status: true,
        deletedAt: true,
        isEmailVerified: true,
      },
    });

    if (
      user &&
      user.status === 'ACTIVE' &&
      user.deletedAt === null &&
      !user.isEmailVerified
    ) {
      const now = new Date();
      const rawToken = generateSecureToken();
      const tokenHash = hashToken(rawToken);
      const expiresAt = new Date(now.getTime() + this.getEmailVerifyTtlMs());

      await this.prisma.$transaction(async (tx) => {
        await tx.authToken.updateMany({
          where: {
            userId: user.id,
            type: TOKEN_TYPES.EMAIL_VERIFICATION,
            usedAt: null,
          },
          data: {
            usedAt: now,
          },
        });

        await tx.authToken.create({
          data: {
            userId: user.id,
            tokenHash,
            type: TOKEN_TYPES.EMAIL_VERIFICATION,
            expiresAt,
          },
        });
      });

      await this.emailService.sendEmailVerification({
        to: user.email,
        token: rawToken,
        expiresAt,
      });
    }

    return {
      accepted: true,
      message: EMAIL_VERIFY_GENERIC_MESSAGE,
      deliveryConfigured: this.emailService.isConfigured(),
    };
  }

  /**
   * Atomically consumes a valid EMAIL_VERIFICATION token and marks the user verified.
   * Safe against token replay and concurrent requests; idempotent if already verified.
   */
  async confirmEmailVerification(rawToken) {
    this.ensureTokenHashConfigured();

    if (typeof rawToken !== 'string' || !REFRESH_TOKEN_PATTERN.test(rawToken)) {
      throw new BadRequestException('Invalid or expired verification token.');
    }

    const incomingHash = hashToken(rawToken);
    const now = new Date();

    const record = await this.prisma.authToken.findUnique({
      where: { tokenHash: incomingHash },
      select: {
        id: true,
        userId: true,
        tokenHash: true,
        type: true,
        expiresAt: true,
        usedAt: true,
        user: {
          select: {
            id: true,
            status: true,
            deletedAt: true,
            isEmailVerified: true,
            emailVerifiedAt: true,
          },
        },
      },
    });

    if (
      !record ||
      record.type !== TOKEN_TYPES.EMAIL_VERIFICATION ||
      !safeEqualHex(record.tokenHash, incomingHash)
    ) {
      throw new BadRequestException('Invalid or expired verification token.');
    }

    if (!record.user || record.user.status !== 'ACTIVE' || record.user.deletedAt !== null) {
      throw new BadRequestException('Invalid or expired verification token.');
    }

    if (record.usedAt !== null || record.expiresAt <= now) {
      throw new BadRequestException('Invalid or expired verification token.');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.authToken.updateMany({
        where: {
          id: record.id,
          type: TOKEN_TYPES.EMAIL_VERIFICATION,
          usedAt: null,
          expiresAt: { gt: now },
        },
        data: {
          usedAt: now,
        },
      });

      if (consumed.count !== 1) {
        throw new BadRequestException('Invalid or expired verification token.');
      }

      if (record.user.isEmailVerified) {
        return {
          verified: true,
          alreadyVerified: true,
          emailVerifiedAt: record.user.emailVerifiedAt,
        };
      }

      const updatedUser = await tx.user.update({
        where: { id: record.userId },
        data: {
          isEmailVerified: true,
          emailVerifiedAt: now,
        },
        select: {
          isEmailVerified: true,
          emailVerifiedAt: true,
        },
      });

      return {
        verified: updatedUser.isEmailVerified,
        alreadyVerified: false,
        emailVerifiedAt: updatedUser.emailVerifiedAt,
      };
    });

    return result;
  }

  /**
   * Issues a short-lived single-use PASSWORD_RESET token without revealing account existence.
   * Invalidates any previous unused password-reset tokens for the user.
   */
  async requestPasswordReset(email) {
    this.ensureTokenHashConfigured();
    const normalizedEmail = normalizeEmail(email);

    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: {
        id: true,
        email: true,
        status: true,
        deletedAt: true,
      },
    });

    if (user && user.status === 'ACTIVE' && user.deletedAt === null) {
      const now = new Date();
      const rawToken = generateSecureToken();
      const tokenHash = hashToken(rawToken);
      const expiresAt = new Date(now.getTime() + this.getPasswordResetTtlMs());

      await this.prisma.$transaction(async (tx) => {
        await tx.authToken.updateMany({
          where: {
            userId: user.id,
            type: TOKEN_TYPES.PASSWORD_RESET,
            usedAt: null,
          },
          data: {
            usedAt: now,
          },
        });

        await tx.authToken.create({
          data: {
            userId: user.id,
            tokenHash,
            type: TOKEN_TYPES.PASSWORD_RESET,
            expiresAt,
          },
        });
      });

      await this.emailService.sendPasswordReset({
        to: user.email,
        token: rawToken,
        expiresAt,
      });
    }

    return {
      accepted: true,
      message: PASSWORD_RESET_GENERIC_MESSAGE,
      deliveryConfigured: this.emailService.isConfigured(),
    };
  }

  /**
   * Atomically consumes a PASSWORD_RESET token, updates the Argon2id password hash,
   * sets passwordChangedAt, resets lockout counters, and revokes ALL active sessions.
   */
  async confirmPasswordReset(rawToken, newPassword) {
    this.ensureTokenHashConfigured();

    if (typeof rawToken !== 'string' || !REFRESH_TOKEN_PATTERN.test(rawToken)) {
      throw new BadRequestException('Invalid or expired password reset token.');
    }

    const incomingHash = hashToken(rawToken);
    const now = new Date();

    const record = await this.prisma.authToken.findUnique({
      where: { tokenHash: incomingHash },
      select: {
        id: true,
        userId: true,
        tokenHash: true,
        type: true,
        expiresAt: true,
        usedAt: true,
        user: {
          select: {
            id: true,
            status: true,
            deletedAt: true,
          },
        },
      },
    });

    if (
      !record ||
      record.type !== TOKEN_TYPES.PASSWORD_RESET ||
      !safeEqualHex(record.tokenHash, incomingHash)
    ) {
      throw new BadRequestException('Invalid or expired password reset token.');
    }

    if (!record.user || record.user.status !== 'ACTIVE' || record.user.deletedAt !== null) {
      throw new BadRequestException('Invalid or expired password reset token.');
    }

    if (record.usedAt !== null || record.expiresAt <= now) {
      throw new BadRequestException('Invalid or expired password reset token.');
    }

    const newPasswordHash = await hashPassword(newPassword);

    return this.prisma.$transaction(async (tx) => {
      const consumed = await tx.authToken.updateMany({
        where: {
          id: record.id,
          type: TOKEN_TYPES.PASSWORD_RESET,
          usedAt: null,
          expiresAt: { gt: now },
        },
        data: {
          usedAt: now,
        },
      });

      if (consumed.count !== 1) {
        throw new BadRequestException('Invalid or expired password reset token.');
      }

      // Invalidate any other outstanding reset tokens for the same user.
      await tx.authToken.updateMany({
        where: {
          userId: record.userId,
          type: TOKEN_TYPES.PASSWORD_RESET,
          usedAt: null,
        },
        data: {
          usedAt: now,
        },
      });

      await tx.user.update({
        where: { id: record.userId },
        data: {
          passwordHash: newPasswordHash,
          passwordChangedAt: now,
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      });

      const revoked = await tx.session.updateMany({
        where: {
          userId: record.userId,
          revokedAt: null,
        },
        data: {
          revokedAt: now,
          revokedReason: 'PASSWORD_RESET',
        },
      });

      return {
        reset: true,
        revokedSessions: revoked.count,
      };
    });
  }
}
