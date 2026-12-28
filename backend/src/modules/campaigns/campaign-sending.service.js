import crypto from 'crypto';
import {
  BadRequestException,
  ConflictException,
  Dependencies,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { recordOutboxWebhookEvent } from '../developer/webhook-outbox.util';
import { EntitlementService } from '../billing/entitlement.service';
import { UsageMeteringService } from '../billing/usage-metering.service';
import { USAGE_METRICS } from '../billing/billing.constants';
import { QUEUE_NAMES } from '../../queues/queue.constants';
import { QueueService } from '../../queues/queue.service';
import { normalizeEmail } from '../contacts/contacts.schemas';
import { REJECTED_SUB_STATUSES } from '../email-verifier/email-verifier.constants';
import { buildCampaignBaseWhereSql } from './campaign-eligibility.util';
import { CampaignsService } from './campaigns.service';
import { personalizeHtml, personalizeText } from './personalization.util';
import { SendingRateLimitService } from './sending-rate-limit.util';
import { classifySmtpError, SmtpTransportService } from './smtp-transport.service';
import { SuppressionService } from './suppression.service';
import {
  buildUnsubscribeHeaders,
  injectUnsubscribeFooterHtml,
  injectUnsubscribeFooterText,
  signUnsubscribeToken,
  verifyUnsubscribeToken,
} from './unsubscribe-token.util';
import { classifyBounceType } from './tracking-token.util';
import { TrackingService } from './tracking.service';
import { validateAndResolveFilterConfig } from '../segments/segments.schemas';
import { buildSegmentWhereSql } from '../segments/segment-query-builder.util';

const DISPATCH_BATCH_SIZE = 100;

/**
 * Converts a wall-clock local datetime (`YYYY-MM-DDTHH:mm` or `YYYY-MM-DD HH:mm:ss`)
 * in the organization's IANA timezone into a UTC Date, handling DST transitions safely.
 */
export function convertLocalDateTimeToUtc(localDateTime, timeZone = 'UTC') {
  const tz = typeof timeZone === 'string' && timeZone.trim() ? timeZone.trim() : 'UTC';
  // Verify timezone is valid IANA identifier.
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
  } catch {
    throw new BadRequestException(`Invalid IANA timezone: "${tz}".`);
  }

  const raw = String(localDateTime || '').trim();
  // If user already supplied ISO string with Z / offset, trust it directly.
  if (/(?:Z|[+-]\d{2}:\d{2})$/i.test(raw)) {
    const dt = new Date(raw);
    if (Number.isNaN(dt.getTime())) {
      throw new BadRequestException('Invalid scheduledAt timestamp.');
    }
    return dt;
  }

  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(raw);
  if (!m) {
    throw new BadRequestException(
      'Invalid scheduledAt format. Use YYYY-MM-DDTHH:mm or an ISO-8601 timestamp.',
    );
  }
  const [, y, mo, d, h, mi, s = '0'] = m;
  const guessUtcMs = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s));

  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const partsToMs = (ms) => {
    const parts = Object.fromEntries(fmt.formatToParts(new Date(ms)).map((p) => [p.type, p.value]));
    const hour = parts.hour === '24' ? '00' : parts.hour;
    return Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(hour),
      Number(parts.minute),
      Number(parts.second),
    );
  };

  // Two-pass adjustment accurately handles DST boundary offsets.
  let offsetMs = partsToMs(guessUtcMs) - guessUtcMs;
  let adjusted = guessUtcMs - offsetMs;
  const offsetAfter = partsToMs(adjusted) - adjusted;
  if (offsetAfter !== offsetMs) {
    adjusted = guessUtcMs - offsetAfter;
  }
  return new Date(adjusted);
}

@Injectable()
@Dependencies(
  PrismaService,
  ConfigService,
  QueueService,
  CampaignsService,
  SmtpTransportService,
  SuppressionService,
  SendingRateLimitService,
  TrackingService,
  EntitlementService,
  UsageMeteringService,
)
export class CampaignSendingService {
  constructor(
    prismaService,
    configService,
    queueService,
    campaignsService,
    smtpTransport,
    suppressionService,
    rateLimitService,
    trackingService = null,
    entitlementService = null,
    usageMeteringService = null,
  ) {
    this.prisma = prismaService;
    this.configService = configService;
    this.queueService = queueService;
    this.campaignsService = campaignsService;
    this.smtp = smtpTransport;
    this.suppressions = suppressionService;
    this.rateLimit = rateLimitService;
    this.tracking = trackingService;
    this.entitlements = entitlementService;
    this.usageMetering = usageMeteringService;
    this.logger = new Logger(CampaignSendingService.name);
  }

  _getUnsubscribeSecret() {
    return (
      this.configService.get('campaignSending.unsubscribeTokenSecret') ||
      this.configService.get('security.tokenHashSecret') ||
      ''
    );
  }

  _buildUnsubscribeUrls({ organizationId, campaignId, email }) {
    const secret = this._getUnsubscribeSecret();
    if (!secret || secret.length < 16) {
      return { token: null, webUrl: null, oneClickUrl: null };
    }
    const token = signUnsubscribeToken({ organizationId, campaignId, email }, secret);
    const webBase = (this.configService.get('campaignSending.unsubscribeBaseUrl') || '').replace(/\/+$/, '');
    const apiBase = (this.configService.get('campaignSending.unsubscribeApiBaseUrl') || '').replace(/\/+$/, '');
    return {
      token,
      webUrl: `${webBase}/${encodeURIComponent(token)}`,
      oneClickUrl: `${apiBase}/${encodeURIComponent(token)}`,
    };
  }

  async _resolveSegmentWhereIfNeeded(organizationId, campaign) {
    if (campaign.recipientSource !== 'SEGMENT') return null;
    const segmentId = campaign.recipientConfig?.segmentId;
    if (!segmentId) return null;
    const segment = await this.prisma.segment.findFirst({
      where: { id: segmentId, organizationId, deletedAt: null },
      select: { filterConfig: true },
    });
    if (!segment) return null;
    const defs = await this.prisma.customFieldDefinition.findMany({
      where: { organizationId },
      select: { id: true, name: true, key: true, fieldType: true, options: true },
    });
    const { resolved } = validateAndResolveFilterConfig(segment.filterConfig, defs);
    return buildSegmentWhereSql(organizationId, resolved);
  }

  async _populateCampaignRecipients(organizationId, campaign) {
    const includeCatchAll =
      typeof campaign.recipientConfig?.includeCatchAll === 'boolean'
        ? campaign.recipientConfig.includeCatchAll
        : true;
    const listId =
      campaign.recipientSource === 'CONTACT_LIST'
        ? campaign.recipientConfig?.listId || null
        : null;
    const segmentWhereSql = await this._resolveSegmentWhereIfNeeded(organizationId, campaign);

    const baseWhereSql = buildCampaignBaseWhereSql({
      organizationId,
      recipientSource: campaign.recipientSource,
      listId,
      segmentWhereSql,
    });

    let lastId = '';
    let totalInserted = 0;

    for (; ;) {
      const cursorClause = lastId
          ? Prisma.sql`AND c.id > ${lastId}`
          : Prisma.empty;
        const rows = await this.prisma.$queryRaw(Prisma.sql`
        SELECT c.id, c.email
        FROM contacts c
        WHERE ${baseWhereSql}
          ${cursorClause}
          AND c.consent_status = 'GRANTED'
          AND c.status NOT IN ('UNSUBSCRIBED', 'BOUNCED', 'COMPLAINED')
        ORDER BY c.id ASC
        LIMIT ${DISPATCH_BATCH_SIZE}
      `);
        if (!rows || rows.length === 0) break;

        const data = rows.map((r) => ({
          organizationId,
          campaignId: campaign.id,
          contactId: r.id,
          emailSnapshot: normalizeEmail(r.email),
          status: 'PENDING',
          idempotencyKey: `${campaign.id}:${r.id}`,
        }));

        const res = await this.prisma.campaignRecipient.createMany({
          data,
          skipDuplicates: true,
        });
        totalInserted += res.count || 0;
        lastId = rows[rows.length - 1].id;
        if (rows.length < DISPATCH_BATCH_SIZE) break;
      }

      return { totalInserted, includeCatchAll };
    }

  async queueCampaign(currentUser, campaignId, { expectedVersion } = {}) {
      const { organizationId, userId } = currentUser;

      if (!this.smtp.isSendingAllowed()) {
        const summary = this.smtp.getSafeConfigSummary();
        throw new ServiceUnavailableException({
          code: summary.enabled ? 'SMTP_NOT_CONFIGURED' : 'SMTP_DISABLED',
          message: summary.enabled
            ? 'SMTP host/port is not configured. Configure SMTP settings in backend/.env before queueing.'
            : 'Campaign SMTP sending is disabled (SMTP_ENABLED=false). Enable it deliberately before queueing real campaigns.',
        });
      }

      const validation = await this.campaignsService.validateCampaign(currentUser, campaignId, {
        markReady: false,
        expectedVersion,
      });
      const campaign = validation.campaign;

      if (!['DRAFT', 'READY', 'SCHEDULED'].includes(campaign.status)) {
        throw new BadRequestException({
          code: 'INVALID_STATUS_TRANSITION',
          message: `Campaign in status ${campaign.status} cannot be queued.`,
        });
      }

      if (!validation.ready) {
        throw new BadRequestException({
          code: 'CAMPAIGN_NOT_READY',
          message: 'Campaign failed Phase 10A validation and cannot be queued.',
          errors: validation.errors,
        });
      }

      if (this.entitlements) {
        await this.entitlements.assertWithinLimit(organizationId, USAGE_METRICS.CAMPAIGN_SENDS, {
          increment: 1,
        });
        await this.entitlements.assertWithinLimit(organizationId, USAGE_METRICS.EMAILS_SENT, {
          increment: Math.max(1, Number(validation.summary?.eligibleCount || 0)),
        });
      }

      const sendingConfigSnapshot = {
        includeCatchAll: campaign.recipientConfig?.includeCatchAll !== false,
        smtp: this.smtp.getSafeConfigSummary(),
        limits: this.rateLimit.getLimits(),
        queuedByUserId: userId,
      };

      const claimed = await this.prisma.$transaction(async (tx) => {
        const updated = await tx.campaign.updateMany({
          where: {
            id: campaign.id,
            organizationId,
            deletedAt: null,
            status: { in: ['DRAFT', 'READY', 'SCHEDULED'] },
            version: campaign.version,
          },
          data: {
            status: 'QUEUED',
            queuedAt: new Date(),
            pausedAt: null,
            updatedByUserId: userId,
            sendingConfig: sendingConfigSnapshot,
            version: { increment: 1 },
          },
        });
        if (updated.count === 0) {
          throw new ConflictException({
            code: 'VERSION_CONFLICT',
            message: 'Campaign was already queued or modified concurrently.',
          });
        }
        return tx.campaign.findFirst({
          where: { id: campaign.id, organizationId },
        });
      });

      if (this.usageMetering) {
        await this.usageMetering
          .recordUsageEvent(this.prisma, {
            organizationId,
            metricKey: USAGE_METRICS.CAMPAIGN_SENDS,
            quantity: 1,
            sourceType: 'campaign',
            sourceId: claimed.id,
            idempotencyKey: `campaign_sends:${claimed.id}:v${claimed.version}`,
          })
          .catch(() => null);
      }

      await this._populateCampaignRecipients(organizationId, claimed);

      // Cancel any stale scheduled job if queued manually.
      await this._removeScheduledJob(campaign.id);

      // Redis payload contains IDs ONLY — never HTML, contacts, or SMTP credentials.
      await this.queueService.enqueueJob(
        QUEUE_NAMES.CAMPAIGN_SEND,
        'campaign:dispatch',
        {
          organizationId,
          campaignId: claimed.id,
          campaignVersion: claimed.version,
        },
        {
          jobId: `campaign-send-${claimed.id}-v${claimed.version}`,
          attempts: 3,
          backoff: { type: 'exponential', delay: 2000 },
        },
      );

      return this.getSendingStatus(organizationId, claimed.id);
    }

  async scheduleCampaign(currentUser, campaignId, { scheduledAt, timezone, expectedVersion } = {}) {
      const { organizationId, userId } = currentUser;
      const org = await this.prisma.organization.findUnique({
        where: { id: organizationId },
        select: { timezone: true },
      });
      const tz = timezone || org?.timezone || 'UTC';
      const utcDate = convertLocalDateTimeToUtc(scheduledAt, tz);

      if (utcDate.getTime() <= Date.now() + 15000) {
        throw new BadRequestException('Scheduled time must be in the future.');
      }

      const validation = await this.campaignsService.validateCampaign(currentUser, campaignId, {
        markReady: false,
        expectedVersion,
      });
      const campaign = validation.campaign;

      if (!['DRAFT', 'READY', 'SCHEDULED'].includes(campaign.status)) {
        throw new BadRequestException(`Campaign in status ${campaign.status} cannot be scheduled.`);
      }
      if (!validation.ready) {
        throw new BadRequestException({
          code: 'CAMPAIGN_NOT_READY',
          message: 'Resolve campaign validation errors before scheduling.',
          errors: validation.errors,
        });
      }

      const updated = await this.prisma.$transaction(async (tx) => {
        const res = await tx.campaign.updateMany({
          where: {
            id: campaign.id,
            organizationId,
            deletedAt: null,
            version: campaign.version,
          },
          data: {
            status: 'SCHEDULED',
            scheduledAt: utcDate,
            updatedByUserId: userId,
            version: { increment: 1 },
          },
        });
        if (res.count === 0) {
          throw new ConflictException('Campaign was modified concurrently.');
        }
        return tx.campaign.findFirst({ where: { id: campaign.id, organizationId } });
      });

      await this._removeScheduledJob(campaign.id);
      const delayMs = Math.max(0, utcDate.getTime() - Date.now());
      await this.queueService.enqueueJob(
        QUEUE_NAMES.CAMPAIGN_SCHEDULE,
        'campaign:scheduled-run',
        {
          organizationId,
          campaignId: updated.id,
          campaignVersion: updated.version,
        },
        {
          jobId: `campaign-schedule-${updated.id}`,
          delay: delayMs,
          attempts: 2,
          backoff: { type: 'exponential', delay: 5000 },
        },
      );

      return {
        campaignId: updated.id,
        status: updated.status,
        scheduledAt: updated.scheduledAt,
        timezone: tz,
      };
    }

  async _removeScheduledJob(campaignId) {
      try {
        const queue = this.queueService.getQueue(QUEUE_NAMES.CAMPAIGN_SCHEDULE);
        const job = await queue.getJob(`campaign-schedule-${campaignId}`);
        if (job) {
          await job.remove().catch(() => null);
        }
      } catch { }
  }

  async pauseCampaign(currentUser, campaignId) {
    const { organizationId, userId } = currentUser;
    const res = await this.prisma.campaign.updateMany({
      where: {
        id: campaignId,
        organizationId,
        deletedAt: null,
        status: { in: ['QUEUED', 'SENDING', 'SCHEDULED'] },
      },
      data: {
        status: 'PAUSED',
        pausedAt: new Date(),
        updatedByUserId: userId,
        version: { increment: 1 },
      },
    });
    if (res.count === 0) {
      const exists = await this.prisma.campaign.findFirst({
        where: { id: campaignId, organizationId, deletedAt: null },
        select: { status: true },
      });
      if (!exists) throw new NotFoundException('Campaign not found.');
      throw new BadRequestException(`Campaign in status ${exists.status} cannot be paused.`);
    }
    await this._removeScheduledJob(campaignId);
    return this.getSendingStatus(organizationId, campaignId);
  }

  async resumeCampaign(currentUser, campaignId) {
    const { organizationId, userId } = currentUser;
    const existing = await this.prisma.campaign.findFirst({
      where: { id: campaignId, organizationId, deletedAt: null },
      select: { id: true, status: true, version: true },
    });
    if (!existing) throw new NotFoundException('Campaign not found.');
    if (existing.status !== 'PAUSED') {
      throw new BadRequestException(`Only PAUSED campaigns can be resumed (current: ${existing.status}).`);
    }
    if (!this.smtp.isSendingAllowed()) {
      throw new ServiceUnavailableException({
        code: 'SMTP_DISABLED',
        message: 'SMTP sending is disabled or not configured.',
      });
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const res = await tx.campaign.updateMany({
        where: { id: campaignId, organizationId, status: 'PAUSED', version: existing.version },
        data: {
          status: 'QUEUED',
          pausedAt: null,
          updatedByUserId: userId,
          version: { increment: 1 },
        },
      });
      if (res.count === 0) throw new ConflictException('Campaign was modified concurrently.');
      return tx.campaign.findFirst({ where: { id: campaignId, organizationId } });
    });

    await this.queueService.enqueueJob(
      QUEUE_NAMES.CAMPAIGN_SEND,
      'campaign:dispatch',
      {
        organizationId,
        campaignId: updated.id,
        campaignVersion: updated.version,
      },
      {
        jobId: `campaign-send-${updated.id}-v${updated.version}`,
      },
    );

    return this.getSendingStatus(organizationId, campaignId);
  }

  async cancelCampaign(currentUser, campaignId) {
    const { organizationId, userId } = currentUser;
    const existing = await this.prisma.campaign.findFirst({
      where: { id: campaignId, organizationId, deletedAt: null },
      select: { id: true, status: true },
    });
    if (!existing) throw new NotFoundException('Campaign not found.');
    if (['COMPLETED', 'CANCELLED'].includes(existing.status)) {
      throw new BadRequestException(`Campaign in status ${existing.status} cannot be cancelled.`);
    }

    await this._removeScheduledJob(campaignId);

    await this.prisma.$transaction(async (tx) => {
      await tx.campaign.update({
        where: { id: existing.id },
        data: {
          status: 'CANCELLED',
          cancelledAt: new Date(),
          updatedByUserId: userId,
          version: { increment: 1 },
        },
      });
      await tx.campaignRecipient.updateMany({
        where: {
          organizationId,
          campaignId: existing.id,
          status: { in: ['PENDING', 'QUEUED'] },
        },
        data: { status: 'CANCELLED' },
      });
    });

    return this.getSendingStatus(organizationId, campaignId);
  }

  /**
   * Worker entry for `campaign-schedule-queue`. Revalidates before dispatching.
   */
  async executeScheduledCampaign(organizationId, campaignId) {
    const campaign = await this.prisma.campaign.findFirst({
      where: { id: campaignId, organizationId, deletedAt: null },
    });
    if (!campaign || campaign.status !== 'SCHEDULED') {
      return { skipped: true, reason: `status=${campaign?.status || 'missing'}` };
    }
    const actor = {
      organizationId,
      userId: campaign.updatedByUserId || campaign.createdByUserId,
    };
    return this.queueCampaign(actor, campaignId, { expectedVersion: campaign.version });
  }

  /**
   * Worker entry for `campaign-send-queue`. Fans out IDs-only jobs per recipient.
   */
  async processCampaignDispatch(organizationId, campaignId) {
    const campaign = await this.prisma.campaign.findFirst({
      where: { id: campaignId, organizationId, deletedAt: null },
    });
    if (!campaign || !['QUEUED', 'SENDING'].includes(campaign.status)) {
      return { skipped: true, status: campaign?.status || 'missing' };
    }

    await this.prisma.campaign.update({
      where: { id: campaign.id },
      data: {
        status: 'SENDING',
        sendingStartedAt: campaign.sendingStartedAt || new Date(),
        startedAt: campaign.startedAt || new Date(),
        lastProcessedAt: new Date(),
      },
    });

    const pending = await this.prisma.campaignRecipient.findMany({
      where: {
        organizationId,
        campaignId: campaign.id,
        status: 'PENDING',
      },
      select: { id: true },
      orderBy: [{ createdAt: 'asc' }],
      take: DISPATCH_BATCH_SIZE,
    });

    if (pending.length === 0) {
      await this._finalizeCampaignIfDone(organizationId, campaign.id);
      return { dispatched: 0 };
    }

    const ids = pending.map((r) => r.id);
    await this.prisma.campaignRecipient.updateMany({
      where: { id: { in: ids }, status: 'PENDING' },
      data: { status: 'QUEUED' },
    });

    for (const recipientId of ids) {
      await this.queueService.enqueueJob(
        QUEUE_NAMES.CAMPAIGN_RECIPIENT,
        'campaign:send-recipient',
        {
          organizationId,
          campaignId: campaign.id,
          campaignRecipientId: recipientId,
          campaignVersion: campaign.version,
        },
        {
          jobId: `recipient-${recipientId}`,
          attempts: 3,
          backoff: { type: 'exponential', delay: 5000 },
        },
      );
    }

    // Schedule next chunk if more PENDING recipients exist.
    const remaining = await this.prisma.campaignRecipient.count({
      where: { organizationId, campaignId: campaign.id, status: 'PENDING' },
    });
    if (remaining > 0) {
      await this.queueService.enqueueJob(
        QUEUE_NAMES.CAMPAIGN_SEND,
        'campaign:dispatch',
        { organizationId, campaignId: campaign.id, campaignVersion: campaign.version },
        { jobId: `campaign-dispatch-${campaign.id}-${Date.now()}`, delay: 1000 },
      );
    }

    return { dispatched: ids.length, remaining };
  }

  /**
   * Fresh final eligibility check immediately before SMTP submission.
   */
  async _evaluateFinalRecipientEligibility(organizationId, contact, includeCatchAll) {
    if (!contact || contact.deletedAt || contact.organizationId !== organizationId) {
      return { eligible: false, reason: 'CONTACT_NOT_FOUND' };
    }
    if (contact.status === 'UNSUBSCRIBED') return { eligible: false, reason: 'UNSUBSCRIBED' };
    if (contact.status === 'BOUNCED') return { eligible: false, reason: 'BOUNCED' };
    if (contact.status === 'COMPLAINED') return { eligible: false, reason: 'COMPLAINED' };
    if (contact.consentStatus !== 'GRANTED') return { eligible: false, reason: 'NO_CONSENT' };

    const normalizedEmail = normalizeEmail(contact.email);
    const orgSuppressed = await this.suppressions.isSuppressed(organizationId, normalizedEmail);
    if (orgSuppressed) {
      return { eligible: false, reason: `ORG_SUPPRESSED_${orgSuppressed.reason}` };
    }

    const verification = await this.prisma.emailVerification.findUnique({
      where: {
        organizationId_normalizedEmail: { organizationId, normalizedEmail },
      },
      select: { status: true, subStatus: true, expiresAt: true },
    });

    if (!verification || new Date(verification.expiresAt) <= new Date()) {
      return { eligible: false, reason: 'MISSING_OR_EXPIRED_VERIFICATION' };
    }
    const subStatus = verification.subStatus || 'NONE';
    if (REJECTED_SUB_STATUSES.has(subStatus)) {
      return { eligible: false, reason: `VERIFICATION_${subStatus}` };
    }
    if (verification.status === 'CATCH_ALL' && !includeCatchAll) {
      return { eligible: false, reason: 'CATCH_ALL_EXCLUDED' };
    }
    if (verification.status !== 'VALID' && verification.status !== 'CATCH_ALL') {
      return { eligible: false, reason: `VERIFICATION_${verification.status}` };
    }

    return { eligible: true, normalizedEmail };
  }

  /**
   * 10-step safe recipient sending pipeline with atomic claim & idempotency.
   */
  async processSingleRecipient(organizationId, campaignId, campaignRecipientId) {
    const claimToken = crypto.randomUUID();
    const claimed = await this.prisma.campaignRecipient.updateMany({
      where: {
        id: campaignRecipientId,
        organizationId,
        campaignId,
        status: { in: ['PENDING', 'QUEUED'] },
      },
      data: {
        status: 'SENDING',
        processingToken: claimToken,
        claimedAt: new Date(),
        lastAttemptAt: new Date(),
        attemptCount: { increment: 1 },
      },
    });

    if (claimed.count === 0) {
      return { skipped: true, reason: 'ALREADY_CLAIMED_OR_PROCESSED' };
    }

    const [campaign, recipient] = await Promise.all([
      this.prisma.campaign.findFirst({
        where: { id: campaignId, organizationId, deletedAt: null },
        include: { template: true },
      }),
      this.prisma.campaignRecipient.findUnique({
        where: { id: campaignRecipientId },
        include: { contact: true },
      }),
    ]);

    if (!campaign || !['QUEUED', 'SENDING'].includes(campaign.status)) {
      const nextStatus = campaign?.status === 'CANCELLED' ? 'CANCELLED' : 'QUEUED';
      await this.prisma.campaignRecipient.update({
        where: { id: campaignRecipientId },
        data: { status: nextStatus, processingToken: null },
      });
      return { skipped: true, reason: `CAMPAIGN_${campaign?.status || 'MISSING'}` };
    }

    const includeCatchAll =
      campaign.sendingConfig?.includeCatchAll ??
      campaign.recipientConfig?.includeCatchAll ??
      true;

    // Fresh final eligibility check immediately before SMTP submission.
    const elig = await this._evaluateFinalRecipientEligibility(
      organizationId,
      recipient?.contact,
      includeCatchAll,
    );

    if (!elig.eligible) {
      await this.prisma.$transaction([
        this.prisma.campaignRecipient.update({
          where: { id: campaignRecipientId },
          data: {
            status: 'SKIPPED',
            skipReason: elig.reason,
            processingToken: null,
          },
        }),
        this.prisma.campaign.update({
          where: { id: campaignId },
          data: {
            skippedCount: { increment: 1 },
            lastProcessedAt: new Date(),
          },
        }),
      ]);
      await this._finalizeCampaignIfDone(organizationId, campaignId);
      return { status: 'SKIPPED', reason: elig.reason };
    }

    // Rate-limit / warm-up check.
    const rateCheck = await this.rateLimit.checkAndConsume({
      organizationId,
      recipientEmail: elig.normalizedEmail,
    });
    if (!rateCheck.allowed) {
      await this.prisma.campaignRecipient.update({
        where: { id: campaignRecipientId },
        data: { status: 'QUEUED', processingToken: null },
      });
      throw new Error(`RATE_LIMITED:${rateCheck.reason}`);
    }

    if (!campaign.template || !campaign.template.compiledHtml) {
      await this._markRecipientFailed(organizationId, campaignId, campaignRecipientId, 'TEMPLATE_MISSING', 'Campaign template is missing compiled HTML.');
      return { status: 'FAILED', code: 'TEMPLATE_MISSING' };
    }

    const unsubscribe = this._buildUnsubscribeUrls({
      organizationId,
      campaignId,
      email: elig.normalizedEmail,
    });
    const headers = buildUnsubscribeHeaders({
      oneClickApiUrl: unsubscribe.oneClickUrl,
      webUnsubscribeUrl: unsubscribe.webUrl,
    });

    const personalizedSubject = personalizeText(campaign.subject || '', recipient.contact, {
      singleLine: true,
    });
    let personalizedHtml = injectUnsubscribeFooterHtml(
      personalizeHtml(campaign.template.compiledHtml, recipient.contact),
      unsubscribe.webUrl,
    );
    if (this.tracking && typeof this.tracking.applyTrackingToHtml === 'function') {
      personalizedHtml = await this.tracking.applyTrackingToHtml(personalizedHtml, {
        organizationId,
        campaignId,
        recipientId: campaignRecipientId,
      });
    }
    const personalizedText = injectUnsubscribeFooterText(
      personalizeText(campaign.template.plainText || '', recipient.contact),
      unsubscribe.webUrl,
    );

    const fromName = campaign.fromName || this.configService.get('smtp.fromName') || 'MailPulse';
    const fromEmail = campaign.fromEmail || this.configService.get('smtp.fromEmail');
    const fromHeader = fromName ? `"${fromName.replace(/["\r\n]/g, '')}" <${fromEmail}>` : fromEmail;

    try {
      const sendRes = await this.smtp.sendMessage({
        from: fromHeader,
        to: elig.normalizedEmail,
        replyTo: campaign.replyToEmail || this.configService.get('smtp.replyTo') || undefined,
        subject: personalizedSubject,
        html: personalizedHtml,
        text: personalizedText,
        headers,
      });

      const now = new Date();
      await this.prisma.$transaction(async (tx) => {
        await tx.campaignRecipient.update({
          where: { id: campaignRecipientId },
          data: {
            status: 'SENT',
            sentAt: now,
            messageId: sendRes.messageId || null,
            lastErrorCode: null,
            safeErrorMessage: null,
            processingToken: null,
          },
        });
        await tx.campaign.update({
          where: { id: campaignId },
          data: {
            sentCount: { increment: 1 },
            totalAttempts: { increment: 1 },
            lastProcessedAt: now,
          },
        });
        await tx.campaignEvent.create({
          data: {
            organizationId,
            campaignId,
            contactId: recipient.contactId,
            email: elig.normalizedEmail,
            eventType: 'SENT',
            externalEventId: `sent:${campaignRecipientId}`,
            metadata: { messageId: sendRes.messageId || null, response: sendRes.response },
          },
        });
        // Atomic outbox write: campaign.sent denotes SMTP acceptance — NOT confirmed inbox delivery!
        await recordOutboxWebhookEvent(tx, {
          organizationId,
          eventType: 'campaign.sent',
          eventKey: `campaign.sent:${campaignRecipientId}`,
          occurredAt: now,
          data: {
            campaignId,
            contactId: recipient.contactId,
            campaignRecipientId,
            messageId: sendRes.messageId || null,
            smtpAccepted: true,
            delivered: false,
          },
        });
        // Atomic idempotent usage metering: SMTP acceptance tracked separately from DELIVERED!
        if (this.usageMetering) {
          await this.usageMetering.recordUsageEvent(tx, {
            organizationId,
            metricKey: USAGE_METRICS.EMAILS_SENT,
            quantity: 1,
            sourceType: 'campaign_recipient',
            sourceId: campaignRecipientId,
            idempotencyKey: `emails_sent:${campaignRecipientId}`,
            metadata: { smtpAccepted: true, delivered: false, campaignId },
          });
        }
      });

      await this._finalizeCampaignIfDone(organizationId, campaignId);

      return { status: 'SENT', messageId: sendRes.messageId };
    } catch (err) {
      const classified = classifySmtpError(err);

      // Safe retry ONLY for clearly transient pre-DATA errors.
      // Ambiguous post-DATA network failures are NOT retried automatically.
      const canRetry = classified.retryable && (recipient?.attemptCount || 1) < 3;

      if (canRetry) {
        await this.prisma.campaignRecipient.update({
          where: { id: campaignRecipientId },
          data: {
            status: 'QUEUED',
            lastErrorCode: classified.code,
            safeErrorMessage: classified.safeMessage,
            processingToken: null,
          },
        });
        await this.prisma.campaign.update({
          where: { id: campaignId },
          data: { totalAttempts: { increment: 1 }, lastProcessedAt: new Date() },
        });
        throw new Error(classified.code);
      }

      await this._markRecipientFailed(
        organizationId,
        campaignId,
        campaignRecipientId,
        classified.code,
        classified.safeMessage,
        recipient?.contactId,
        elig.normalizedEmail,
      );
      await this._finalizeCampaignIfDone(organizationId, campaignId);
      return { status: 'FAILED', code: classified.code };
    }
  }

  async _markRecipientFailed(
    organizationId,
    campaignId,
    recipientId,
    code,
    safeMessage,
    contactId = null,
    email = null,
  ) {
    const now = new Date();
    const ops = [
      this.prisma.campaignRecipient.update({
        where: { id: recipientId },
        data: {
          status: 'FAILED',
          failedAt: now,
          lastErrorCode: String(code || 'SMTP_ERROR').slice(0, 80),
          safeErrorMessage: String(safeMessage || 'SMTP submission failed.').slice(0, 500),
          processingToken: null,
        },
      }),
      this.prisma.campaign.update({
        where: { id: campaignId },
        data: {
          failedCount: { increment: 1 },
          totalAttempts: { increment: 1 },
          lastProcessedAt: now,
        },
      }),
    ];
    if (email) {
      ops.push(
        this.prisma.campaignEvent.create({
          data: {
            organizationId,
            campaignId,
            contactId,
            email,
            eventType: 'FAILED',
            externalEventId: `failed:${recipientId}`,
            metadata: { code },
          },
        }),
      );
    }
    await this.prisma.$transaction(ops);
  }

  async _finalizeCampaignIfDone(organizationId, campaignId) {
    const remaining = await this.prisma.campaignRecipient.count({
      where: {
        organizationId,
        campaignId,
        status: { in: ['PENDING', 'QUEUED', 'SENDING'] },
      },
    });
    if (remaining > 0) return;

    const campaign = await this.prisma.campaign.findFirst({
      where: { id: campaignId, organizationId },
      select: { status: true, sentCount: true, failedCount: true },
    });
    if (!campaign || !['QUEUED', 'SENDING'].includes(campaign.status)) return;

    const finalStatus =
      campaign.sentCount === 0 && campaign.failedCount > 0 ? 'FAILED' : 'COMPLETED';
    await this.prisma.campaign.update({
      where: { id: campaignId },
      data: {
        status: finalStatus,
        sendingCompletedAt: new Date(),
        completedAt: new Date(),
        lastProcessedAt: new Date(),
      },
    });
  }

  async getSendingStatus(organizationId, campaignId) {
    const campaign = await this.prisma.campaign.findFirst({
      where: { id: campaignId, organizationId, deletedAt: null },
      select: {
        id: true,
        name: true,
        status: true,
        version: true,
        scheduledAt: true,
        queuedAt: true,
        pausedAt: true,
        sendingStartedAt: true,
        sendingCompletedAt: true,
        lastProcessedAt: true,
        eligibleCount: true,
        recipientCount: true,
        catchAllCount: true,
        sentCount: true,
        deliveredCount: true,
        bouncedCount: true,
        complainedCount: true,
        failedCount: true,
        skippedCount: true,
        totalAttempts: true,
      },
    });
    if (!campaign) throw new NotFoundException('Campaign not found.');

    const [grouped, recentEvents] = await Promise.all([
      this.prisma.campaignRecipient.groupBy({
        by: ['status'],
        where: { organizationId, campaignId },
        _count: { _all: true },
      }),
      this.prisma.campaignEvent.findMany({
        where: { organizationId, campaignId },
        orderBy: [{ occurredAt: 'desc' }],
        take: 25,
        select: {
          id: true,
          email: true,
          eventType: true,
          metadata: true,
          occurredAt: true,
        },
      }),
    ]);

    const recipientCounts = {
      PENDING: 0,
      QUEUED: 0,
      SENDING: 0,
      SENT: 0,
      DELIVERED: 0,
      BOUNCED: 0,
      COMPLAINED: 0,
      FAILED: 0,
      SKIPPED: 0,
      CANCELLED: 0,
    };
    for (const g of grouped) {
      recipientCounts[g.status] = g._count._all;
    }

    return {
      campaign,
      recipientCounts,
      recentEvents,
      smtp: this.smtp.getSafeConfigSummary(),
    };
  }

  async getRecipientDetail(organizationId, campaignId, recipientId) {
    const recipient = await this.prisma.campaignRecipient.findFirst({
      where: { id: recipientId, campaignId, organizationId },
      select: {
        id: true,
        campaignId: true,
        contactId: true,
        emailSnapshot: true,
        status: true,
        attemptCount: true,
        lastAttemptAt: true,
        sentAt: true,
        deliveredAt: true,
        failedAt: true,
        lastErrorCode: true,
        safeErrorMessage: true,
        skipReason: true,
        messageId: true,
        createdAt: true,
        updatedAt: true,
      },
    });
    if (!recipient) throw new NotFoundException('Campaign recipient not found.');
    return recipient;
  }

  async previewUnsubscribe(token) {
    const secret = this._getUnsubscribeSecret();
    const verified = verifyUnsubscribeToken(token, secret);
    if (!verified) {
      throw new BadRequestException('Invalid or tampered unsubscribe link.');
    }
    const org = await this.prisma.organization.findUnique({
      where: { id: verified.organizationId },
      select: { name: true },
    });
    if (!org) throw new NotFoundException('Unsubscribe target not found.');

    const existing = await this.suppressions.isSuppressed(verified.organizationId, verified.email);
    return {
      email: verified.email,
      organizationName: org.name,
      alreadyUnsubscribed: Boolean(existing),
    };
  }

  async processUnsubscribe(token, source = 'unsubscribe_link') {
    const secret = this._getUnsubscribeSecret();
    const verified = verifyUnsubscribeToken(token, secret);
    if (!verified) {
      throw new BadRequestException('Invalid or tampered unsubscribe link.');
    }

    const email = normalizeEmail(verified.email);
    await this.prisma.$transaction(async (tx) => {
      await this.suppressions.addSuppression(tx, {
        organizationId: verified.organizationId,
        email,
        reason: 'UNSUBSCRIBED',
        source,
      });

      await tx.contact.updateMany({
        where: { organizationId: verified.organizationId, activeEmail: email, deletedAt: null },
        data: {
          status: 'UNSUBSCRIBED',
          consentStatus: 'WITHDRAWN',
          consentUpdatedAt: new Date(),
        },
      });

      if (verified.campaignId) {
        const contact = await tx.contact.findFirst({
          where: { organizationId: verified.organizationId, activeEmail: email },
          select: { id: true },
        });
        const createdEvt = await tx.campaignEvent.createMany({
          data: [
            {
              organizationId: verified.organizationId,
              campaignId: verified.campaignId,
              contactId: contact?.id || null,
              email,
              eventType: 'UNSUBSCRIBED',
              externalEventId: `unsub:${verified.campaignId}:${email}`,
              metadata: { source },
            },
          ],
          skipDuplicates: true,
        });
        if (createdEvt.count > 0) {
          await tx.campaign.update({
            where: { id: verified.campaignId },
            data: { unsubscribeCount: { increment: 1 } },
          });
          await recordOutboxWebhookEvent(tx, {
            organizationId: verified.organizationId,
            eventType: 'campaign.unsubscribed',
            eventKey: `campaign.unsubscribed:${verified.campaignId}:${contact?.id || 'ext'}:${source}`,
            data: {
              campaignId: verified.campaignId,
              contactId: contact?.id || null,
              source,
            },
          });
        }
      }
    });

    return { unsubscribed: true, email };
  }

  /**
   * Idempotent handler for authenticated Postfix DSN / bounce / complaint / delivery events.
   */
  async ingestDeliveryEvent({
    organizationId,
    campaignId,
    email,
    eventType,
    externalEventId,
    bounceType = null,
    smtpCode = null,
    providerMessageId = null,
    occurredAt = null,
    metadata = {},
  }) {
    const normalizedEmail = normalizeEmail(email);
    if (!organizationId || !campaignId || !normalizedEmail || !eventType) {
      throw new BadRequestException('Missing required delivery event fields.');
    }

    if (externalEventId) {
      const dup = await this.prisma.campaignEvent.findUnique({
        where: { externalEventId },
        select: { id: true },
      });
      if (dup) {
        return { duplicate: true, eventId: dup.id };
      }
    }

    const campaign = await this.prisma.campaign.findFirst({
      where: { id: campaignId, organizationId },
      select: { id: true },
    });
    if (!campaign) throw new NotFoundException('Campaign not found.');

    const contact = await this.prisma.contact.findFirst({
      where: { organizationId, activeEmail: normalizedEmail, deletedAt: null },
      select: { id: true },
    });

    const recipient = contact
      ? await this.prisma.campaignRecipient.findFirst({
          where: { organizationId, campaignId, contactId: contact.id },
          select: { id: true, softBounceCount: true },
        })
      : await this.prisma.campaignRecipient.findFirst({
          where: { organizationId, campaignId, emailSnapshot: normalizedEmail },
          select: { id: true, softBounceCount: true },
        });

const classifiedBounce =
  eventType === 'BOUNCED' ? classifyBounceType(bounceType, smtpCode) : null;
const softThreshold =
  this.configService.get('campaignSending.softBounceSuppressionThreshold') || 3;
const occurredDate = occurredAt ? new Date(occurredAt) : new Date();
const safeOccurredAt = Number.isNaN(occurredDate.getTime()) ? new Date() : occurredDate;
const now = new Date();

const event = await this.prisma.$transaction(async (tx) => {
  const created = await tx.campaignEvent.create({
    data: {
      organizationId,
      campaignId,
      campaignRecipientId: recipient?.id || null,
      contactId: contact?.id || null,
      email: normalizedEmail,
      eventType,
      bounceType: classifiedBounce,
      providerMessageId: providerMessageId ? String(providerMessageId).slice(0, 255) : null,
      externalEventId: externalEventId || null,
      metadata: metadata || null,
      occurredAt: safeOccurredAt,
      receivedAt: now,
    },
  });

  if (eventType === 'DELIVERED') {
    await tx.campaign.update({
      where: { id: campaignId },
      data: { deliveredCount: { increment: 1 } },
    });
    if (recipient) {
      await tx.campaignRecipient.update({
        where: { id: recipient.id },
        data: { status: 'DELIVERED', deliveredAt: safeOccurredAt },
      });
    }
    await recordOutboxWebhookEvent(tx, {
      organizationId,
      eventType: 'campaign.delivered',
      eventKey: `campaign.delivered:${created.id}`,
      occurredAt: safeOccurredAt,
      data: {
        campaignId,
        contactId: contact?.id || null,
        campaignEventId: created.id,
        providerMessageId: providerMessageId || null,
      },
    });
  } else if (eventType === 'BOUNCED') {
    const isHard = classifiedBounce === 'HARD_BOUNCE';
    const isSoft = classifiedBounce === 'SOFT_BOUNCE';

    await tx.campaign.update({
      where: { id: campaignId },
      data: {
        bouncedCount: { increment: 1 },
        ...(isHard ? { hardBounceCount: { increment: 1 } } : {}),
        ...(isSoft ? { softBounceCount: { increment: 1 } } : {}),
      },
    });
    await recordOutboxWebhookEvent(tx, {
      organizationId,
      eventType: 'campaign.bounced',
      eventKey: `campaign.bounced:${created.id}`,
      occurredAt: safeOccurredAt,
      data: {
        campaignId,
        contactId: contact?.id || null,
        campaignEventId: created.id,
        bounceType: classifiedBounce,
      },
    });

    let nextSoftCount = recipient?.softBounceCount || 0;
    if (recipient) {
      nextSoftCount = isSoft ? nextSoftCount + 1 : nextSoftCount;
      await tx.campaignRecipient.update({
        where: { id: recipient.id },
        data: {
          status: 'BOUNCED',
          ...(isSoft ? { softBounceCount: { increment: 1 } } : {}),
        },
      });
    }

    const shouldSuppress = isHard || (isSoft && nextSoftCount >= softThreshold);
    if (shouldSuppress) {
      await this.suppressions.addSuppression(tx, {
        organizationId,
        email: normalizedEmail,
        reason: isHard ? 'HARD_BOUNCE' : 'SOFT_BOUNCE_THRESHOLD',
        source: isHard ? 'postfix_dsn_hard' : 'repeated_soft_bounce',
      });
      await tx.contact.updateMany({
        where: { organizationId, activeEmail: normalizedEmail, deletedAt: null },
        data: { status: 'BOUNCED' },
      });
    }
  } else if (eventType === 'COMPLAINED') {
    await tx.campaign.update({
      where: { id: campaignId },
      data: { complainedCount: { increment: 1 } },
    });
    await recordOutboxWebhookEvent(tx, {
      organizationId,
      eventType: 'campaign.complained',
      eventKey: `campaign.complained:${created.id}`,
      occurredAt: safeOccurredAt,
      data: {
        campaignId,
        contactId: contact?.id || null,
        campaignEventId: created.id,
      },
    });
    await this.suppressions.addSuppression(tx, {
      organizationId,
      email: normalizedEmail,
      reason: 'COMPLAINT',
      source: 'feedback_loop',
    });
    await tx.contact.updateMany({
      where: { organizationId, activeEmail: normalizedEmail, deletedAt: null },
      data: { status: 'COMPLAINED', consentStatus: 'WITHDRAWN', consentUpdatedAt: now },
    });
    if (recipient) {
      await tx.campaignRecipient.update({
        where: { id: recipient.id },
        data: { status: 'COMPLAINED' },
      });
    }
  } else if (eventType === 'UNSUBSCRIBED') {
    await tx.campaign.update({
      where: { id: campaignId },
      data: { unsubscribeCount: { increment: 1 } },
    });
    await this.suppressions.addSuppression(tx, {
      organizationId,
      email: normalizedEmail,
      reason: 'UNSUBSCRIBED',
      source: 'feedback_loop',
    });
    await tx.contact.updateMany({
      where: { organizationId, activeEmail: normalizedEmail, deletedAt: null },
      data: { status: 'UNSUBSCRIBED', consentStatus: 'WITHDRAWN', consentUpdatedAt: now },
    });
    await recordOutboxWebhookEvent(tx, {
      organizationId,
      eventType: 'campaign.unsubscribed',
      eventKey: `campaign.unsubscribed:${campaignId}:${contact?.id || 'ext'}:feedback_loop:${created.id}`,
      occurredAt: safeOccurredAt,
      data: {
        campaignId,
        contactId: contact?.id || null,
        campaignEventId: created.id,
        source: 'feedback_loop',
      },
    });
  }

  return created;
});

return { duplicate: false, eventId: event.id, bounceType: classifiedBounce };
  }
}
