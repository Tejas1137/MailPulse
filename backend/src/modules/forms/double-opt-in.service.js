import crypto from 'node:crypto';
import {
  BadRequestException,
  Dependencies,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../database/prisma.service';
import { recordOutboxWebhookEvent } from '../developer/webhook-outbox.util';

const DEFAULT_OPT_IN_TTL_HOURS = 48;

export function generateOptInToken() {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashOptInToken(rawToken, secret = process.env.TOKEN_HASH_SECRET) {
  const key =
    typeof secret === 'string' && secret.trim().length > 0
      ? secret
      : 'mailpulse-dev-opt-in-salt';
  return crypto
    .createHmac('sha256', key)
    .update(String(rawToken || '').trim())
    .digest('hex');
}

@Injectable()
@Dependencies(PrismaService, ConfigService)
export class DoubleOptInService {
  constructor(prismaService, configService) {
    this.prisma = prismaService;
    this.configService = configService;
    this.logger = new Logger(DoubleOptInService.name);
  }

  /**
   * Creates a single-use double opt-in confirmation token.
   * Only the HMAC-SHA256 hash is stored in MySQL; the raw token is never logged.
   * While SMTP_ENABLED=false, emailDispatched stays false and no email is sent.
   */
  async createPendingConfirmation({
    organizationId,
    contactId,
    formId = null,
    submissionId = null,
    consentSource,
    consentEvidence = null,
    ttlHours = DEFAULT_OPT_IN_TTL_HOURS,
  }) {
    const rawToken = generateOptInToken();
    const tokenHash = hashOptInToken(rawToken, this.configService.get('security.tokenHashSecret'));
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ttlHours * 60 * 60 * 1000);
    const smtpEnabled = Boolean(this.configService.get('campaignSending.smtpEnabled'));
    const isProduction = this.configService.get('env') === 'production';

    const record = await this.prisma.doubleOptInToken.create({
      data: {
        organizationId,
        contactId,
        formId,
        submissionId,
        tokenHash,
        status: 'PENDING',
        consentSource: String(consentSource || 'form').slice(0, 120),
        consentEvidence: consentEvidence || {},
        emailDispatched: false,
        dispatchNote: smtpEnabled
          ? 'Queued for transactional confirmation email dispatch.'
          : 'SMTP_ENABLED=false — confirmation email was NOT sent. Opt-in remains pending.',
        expiresAt,
      },
      select: {
        id: true,
        status: true,
        expiresAt: true,
        emailDispatched: true,
        dispatchNote: true,
      },
    });

    if (submissionId) {
      await this.prisma.formSubmission.update({
        where: { id: submissionId },
        data: {
          optInStatus: 'PENDING',
          doubleOptInPending: true,
        },
      });
    }

    // Expose rawToken ONLY in non-production internal callers for safe automated tests.
    return {
      ...record,
      ...(!isProduction ? { _testOnlyToken: rawToken } : {}),
    };
  }

  /**
   * Atomically consumes a confirmation token (single-use, replay-proof, expiry-checked).
   * Preserves DENIED / WITHDRAWN consent — NEVER automatically upgrades them!
   */
  async confirmToken(rawToken) {
    if (typeof rawToken !== 'string' || rawToken.trim().length < 20) {
      throw new BadRequestException({
        code: 'INVALID_OPT_IN_TOKEN',
        message: 'Confirmation link is invalid or malformed.',
      });
    }

    const tokenHash = hashOptInToken(rawToken, this.configService.get('security.tokenHashSecret'));
    const now = new Date();

    const result = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.doubleOptInToken.findUnique({
        where: { tokenHash },
      });

      if (!existing) {
        return { ok: false, code: 'TOKEN_NOT_FOUND', message: 'Confirmation link is invalid.' };
      }

      if (existing.status === 'CONFIRMED') {
        return { ok: false, code: 'TOKEN_ALREADY_USED', message: 'This confirmation link has already been used.' };
      }

      if (existing.status !== 'PENDING') {
        return { ok: false, code: 'TOKEN_INVALID_STATE', message: 'This confirmation link is no longer active.' };
      }

      if (new Date(existing.expiresAt) <= now) {
        await tx.doubleOptInToken.updateMany({
          where: { id: existing.id, status: 'PENDING' },
          data: { status: 'EXPIRED' },
        });
        return { ok: false, code: 'TOKEN_EXPIRED', message: 'This confirmation link has expired.' };
      }

      // Atomic single-use claim prevents concurrent replay races
      const claimed = await tx.doubleOptInToken.updateMany({
        where: {
          id: existing.id,
          status: 'PENDING',
          expiresAt: { gt: now },
        },
        data: {
          status: 'CONFIRMED',
          confirmedAt: now,
        },
      });

      if (claimed.count !== 1) {
        return { ok: false, code: 'TOKEN_ALREADY_USED', message: 'This confirmation link has already been used.' };
      }

      const contact = await tx.contact.findFirst({
        where: {
          id: existing.contactId,
          organizationId: existing.organizationId,
          deletedAt: null,
        },
        select: { id: true, consentStatus: true, status: true },
      });

      let consentUpdated = false;
      let preservedReason = null;

      if (contact) {
        if (contact.consentStatus === 'DENIED' || contact.consentStatus === 'WITHDRAWN') {
          // NEVER upgrade DENIED or WITHDRAWN automatically
          preservedReason = `Existing consent status (${contact.consentStatus}) was preserved.`;
        } else {
          await tx.contact.update({
            where: { id: contact.id },
            data: {
              consentStatus: 'GRANTED',
              consentSource: existing.consentSource,
              consentedAt: existing.createdAt,
              consentUpdatedAt: now,
              ...(contact.status === 'PENDING' ? { status: 'SUBSCRIBED' } : {}),
            },
          });
          consentUpdated = true;
        }
      }

      if (existing.submissionId) {
        await tx.formSubmission.update({
          where: { id: existing.submissionId },
          data: {
            optInStatus: 'CONFIRMED',
            optInConfirmedAt: now,
            doubleOptInPending: false,
            ...(consentUpdated ? { consentGranted: true } : {}),
          },
        });
      }

      // Record privacy-safe confirmation analytics event (idempotent per token)
      const eventDate = now.toISOString().slice(0, 10);
      await tx.pageAnalyticsEvent
        .create({
          data: {
            organizationId: existing.organizationId,
            formId: existing.formId || null,
            eventType: 'OPT_IN_CONFIRMED',
            visitorHash: existing.tokenHash,
            eventDate,
            dedupeKey: `OPT_IN_CONFIRMED:${existing.id}`,
            occurredAt: now,
          },
        })
        .catch(() => null);

      // Record transactional outbox webhook event atomically inside same tx
      await recordOutboxWebhookEvent(tx, {
        organizationId: existing.organizationId,
        eventType: 'form.opt_in_confirmed',
        eventKey: `form.opt_in_confirmed:${existing.id}`,
        occurredAt: now,
        data: {
          contactId: existing.contactId,
          formId: existing.formId || null,
          submissionId: existing.submissionId || null,
          consentUpdated,
          confirmedAt: now.toISOString(),
        },
      });

      return {
        ok: true,
        confirmed: true,
        confirmedAt: now.toISOString(),
        consentUpdated,
        preservedReason,
      };
    });

    if (!result.ok) {
      throw new BadRequestException({
        code: result.code,
        message: result.message,
      });
    }

    return {
      confirmed: true,
      confirmedAt: result.confirmedAt,
      consentUpdated: result.consentUpdated,
      message: result.consentUpdated
        ? 'Your subscription has been confirmed!'
        : result.preservedReason || 'Confirmation recorded.',
    };
  }
}
