import crypto from 'node:crypto';
import {
  Dependencies,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../database/prisma.service';
import { QueueService } from '../../queues/queue.service';
import { QUEUE_NAMES } from '../../queues/queue.constants';
import {
  WEBHOOK_MAX_ATTEMPTS,
  WEBHOOK_MAX_RESPONSE_BYTES,
  WEBHOOK_TIMEOUT_MS,
} from './developer.constants';
import {
  decryptWebhookSecret,
  signWebhookPayload,
} from './developer-crypto.util';
import { postWebhookPinnedIp, validateWebhookUrl } from './ssrf-guard.util';
import { recordOutboxWebhookEvent } from './webhook-outbox.util';

@Injectable()
@Dependencies(PrismaService, QueueService, ConfigService)
export class WebhookEventsService {
  constructor(prismaService, queueService, configService) {
    this.prisma = prismaService;
    this.queue = queueService;
    this.configService = configService;
    this.logger = new Logger(WebhookEventsService.name);
  }

  _getEncryptionSecret() {
    return (
      this.configService.get('security.tokenHashSecret') ||
      this.configService.get('jwt.accessSecret')
    );
  }

  /**
   * Records a WebhookEvent in the durable outbox and immediately dispatches it
   * to matching subscriptions. Safe to call directly or via the background sweeper.
   */
  async emitWebhookEvent({ organizationId, eventType, data = {}, eventKey = null }) {
    const outbox = await recordOutboxWebhookEvent(this.prisma, {
      organizationId,
      eventType,
      data,
      eventKey,
    });
    if (!outbox.recorded || !outbox.webhookEventId) {
      return { created: 0, duplicate: Boolean(outbox.duplicate) };
    }
    const dispatched = await this.dispatchOutboxEventById(outbox.webhookEventId);
    return { created: dispatched.deliveriesCreated, eventId: outbox.eventId };
  }

  /**
   * Idempotently fans out a single PENDING WebhookEvent to all matching ACTIVE
   * subscriptions using UNIQUE(subscription_id, webhook_event_id) and enqueues
   * IDs-only BullMQ delivery jobs.
   */
  async dispatchOutboxEventById(webhookEventId) {
    const event = await this.prisma.webhookEvent.findUnique({
      where: { id: webhookEventId },
      select: {
        id: true,
        organizationId: true,
        eventType: true,
        outboxStatus: true,
      },
    });
    if (!event) return { skipped: true, deliveriesCreated: 0 };

    const subscriptions = await this.prisma.webhookSubscription.findMany({
      where: {
        organizationId: event.organizationId,
        deletedAt: null,
        status: 'ACTIVE',
      },
      select: { id: true, events: true },
    });

    const matching = subscriptions.filter(
      (s) => Array.isArray(s.events) && s.events.includes(event.eventType),
    );

    let deliveriesCreated = 0;
    for (const sub of matching) {
      const existing = await this.prisma.webhookDelivery.findUnique({
        where: {
          subscriptionId_webhookEventId: {
            subscriptionId: sub.id,
            webhookEventId: event.id,
          },
        },
        select: { id: true, status: true },
      });

      let deliveryIdRecord = existing?.id || null;
      if (!existing) {
        try {
          const created = await this.prisma.webhookDelivery.create({
            data: {
              organizationId: event.organizationId,
              subscriptionId: sub.id,
              webhookEventId: event.id,
              deliveryId: `dlv_${crypto.randomBytes(12).toString('hex')}`,
              status: 'PENDING',
              maxAttempts: WEBHOOK_MAX_ATTEMPTS,
            },
            select: { id: true },
          });
          deliveryIdRecord = created.id;
          deliveriesCreated += 1;
        } catch (err) {
          if (err?.code === 'P2002') {
            continue;
          }
          throw err;
        }
      } else if (existing.status !== 'PENDING') {
        continue;
      }

      if (deliveryIdRecord) {
        const enqueueRes = await this.queue
          .enqueueJob(
            QUEUE_NAMES.WEBHOOK_DELIVERY,
            'deliver-webhook',
            { deliveryRecordId: deliveryIdRecord, organizationId: event.organizationId },
            {
              jobId: `wh_${deliveryIdRecord}`,
              attempts: 1,
            },
          )
          .then(() => true)
          .catch(() => false);

        if (!enqueueRes) {
          // Leave outboxStatus PENDING so background sweeper retries queue publication!
          return { deliveriesCreated, queueFailed: true };
        }
      }
    }

    await this.prisma.webhookEvent.update({
      where: { id: event.id },
      data: {
        outboxStatus: 'DISPATCHED',
        dispatchedAt: new Date(),
      },
    });

    return { deliveriesCreated, queueFailed: false };
  }

  /**
   * Background outbox publisher: recovers any PENDING WebhookEvent records left
   * behind after crashes, transient Redis outages, or worker restarts.
   */
  async dispatchPendingOutboxEvents(batchSize = 50) {
    const pending = await this.prisma.webhookEvent.findMany({
      where: { outboxStatus: 'PENDING' },
      orderBy: [{ createdAt: 'asc' }],
      take: batchSize,
      select: { id: true },
    });

    let processed = 0;
    let totalDeliveries = 0;
    for (const row of pending) {
      const res = await this.dispatchOutboxEventById(row.id).catch(() => ({
        deliveriesCreated: 0,
        queueFailed: true,
      }));
      totalDeliveries += res.deliveriesCreated || 0;
      if (!res.queueFailed) processed += 1;
    }
    return { scanned: pending.length, processed, totalDeliveries };
  }

  /**
   * Executes a single outbound webhook delivery with full SSRF re-validation,
   * DNS-rebinding pinned-IP connection, redirects disabled, HMAC-SHA256 signing,
   * timeouts, bounded response body size, and exponential backoff + jitter.
   */
  async processDelivery(deliveryRecordId, { fetchImpl = null, lookupFn } = {}) {
    const delivery = await this.prisma.webhookDelivery.findUnique({
      where: { id: deliveryRecordId },
      include: {
        subscription: true,
        event: true,
      },
    });

    if (!delivery) return { skipped: true, reason: 'NOT_FOUND' };
    if (delivery.status === 'SUCCEEDED') {
      return { skipped: true, reason: 'ALREADY_SUCCEEDED' };
    }
    if (!delivery.subscription || delivery.subscription.deletedAt || delivery.subscription.status !== 'ACTIVE') {
      await this.prisma.webhookDelivery.update({
        where: { id: delivery.id },
        data: {
          status: 'FAILED',
          lastErrorCode: 'SUBSCRIPTION_INACTIVE',
          lastErrorMessage: 'Webhook subscription is paused, disabled, or deleted.',
        },
      });
      return { skipped: true, reason: 'SUBSCRIPTION_INACTIVE' };
    }

    const attemptNumber = delivery.attemptCount + 1;
    await this.prisma.webhookDelivery.update({
      where: { id: delivery.id },
      data: {
        status: 'PROCESSING',
        attemptCount: attemptNumber,
      },
    });

    // Re-validate URL + DNS before every delivery attempt and pin the resolved IP!
    const isProd = this.configService.get('env') === 'production';
    const ssrf = await validateWebhookUrl(delivery.subscription.url, {
      requireHttps: isProd,
      ...(lookupFn ? { lookupFn } : {}),
    });

    if (!ssrf.valid) {
      await this.prisma.webhookDelivery.update({
        where: { id: delivery.id },
        data: {
          status: 'DEAD_LETTER',
          lastErrorCode: 'SSRF_BLOCKED',
          lastErrorMessage: ssrf.reason,
        },
      });
      return { delivered: false, status: 'DEAD_LETTER', errorCode: 'SSRF_BLOCKED' };
    }

    const signingSecret = decryptWebhookSecret(
      delivery.subscription.signingSecretEncrypted,
      this._getEncryptionSecret(),
    );
    const rawBody = JSON.stringify(delivery.event.payload);
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const signature = signWebhookPayload({ rawBody, timestamp, secret: signingSecret });

    const headers = {
      'Content-Type': 'application/json',
      'User-Agent': 'MailPulse-Webhooks/1.0',
      'X-MailPulse-Event': delivery.event.eventType,
      'X-MailPulse-Event-Id': delivery.event.eventId,
      'X-MailPulse-Delivery-Id': delivery.deliveryId,
      'X-MailPulse-Timestamp': timestamp,
      'X-MailPulse-Signature': signature,
    };

    try {
      const response = fetchImpl
        ? await fetchImpl(ssrf.url, {
            method: 'POST',
            redirect: 'manual',
            headers,
            body: rawBody,
          })
        : await postWebhookPinnedIp({
            url: ssrf.url,
            hostname: ssrf.hostname,
            pinnedIp: ssrf.pinnedIp,
            family: ssrf.family,
            headers,
            body: rawBody,
            timeoutMs: WEBHOOK_TIMEOUT_MS,
            maxResponseBytes: WEBHOOK_MAX_RESPONSE_BYTES,
          });

      const statusCode = Number(response.status || 0);
      let snippet = '';
      try {
        const text = await response.text();
        snippet = String(text || '').slice(0, WEBHOOK_MAX_RESPONSE_BYTES);
      } catch {
        snippet = '';
      }

      if (statusCode >= 200 && statusCode < 300) {
        await this.prisma.webhookDelivery.update({
          where: { id: delivery.id },
          data: {
            status: 'SUCCEEDED',
            lastStatusCode: statusCode,
            lastResponseSnippet: snippet.slice(0, 950),
            lastErrorCode: null,
            lastErrorMessage: null,
            deliveredAt: new Date(),
            nextAttemptAt: null,
          },
        });
        return { delivered: true, status: 'SUCCEEDED', statusCode };
      }

      if (statusCode >= 300 && statusCode < 400) {
        await this.prisma.webhookDelivery.update({
          where: { id: delivery.id },
          data: {
            status: 'DEAD_LETTER',
            lastStatusCode: statusCode,
            lastErrorCode: 'REDIRECT_BLOCKED',
            lastErrorMessage: 'Redirects are disabled for outbound webhooks.',
          },
        });
        return { delivered: false, status: 'DEAD_LETTER', errorCode: 'REDIRECT_BLOCKED' };
      }

      const retryable = statusCode === 429 || statusCode >= 500;
      if (!retryable || attemptNumber >= delivery.maxAttempts) {
        const finalStatus = attemptNumber >= delivery.maxAttempts ? 'DEAD_LETTER' : 'FAILED';
        await this.prisma.webhookDelivery.update({
          where: { id: delivery.id },
          data: {
            status: finalStatus,
            lastStatusCode: statusCode,
            lastResponseSnippet: snippet.slice(0, 950),
            lastErrorCode: retryable ? 'MAX_ATTEMPTS_EXCEEDED' : `HTTP_${statusCode}`,
            lastErrorMessage: `Endpoint responded with HTTP ${statusCode}.`,
          },
        });
        return { delivered: false, status: finalStatus, statusCode };
      }

      return this._scheduleRetry(delivery, attemptNumber, `HTTP_${statusCode}`, `Endpoint responded with HTTP ${statusCode}.`, statusCode);
    } catch (err) {
      const isTimeout = err?.name === 'AbortError';
      const code = isTimeout ? 'TIMEOUT' : 'NETWORK_ERROR';
      const msg = isTimeout ? 'Webhook request timed out.' : 'Could not connect to webhook endpoint.';

      if (attemptNumber >= delivery.maxAttempts) {
        await this.prisma.webhookDelivery.update({
          where: { id: delivery.id },
          data: {
            status: 'DEAD_LETTER',
            lastErrorCode: code,
            lastErrorMessage: msg,
          },
        });
        return { delivered: false, status: 'DEAD_LETTER', errorCode: code };
      }

      return this._scheduleRetry(delivery, attemptNumber, code, msg, null);
    }
  }

  async _scheduleRetry(delivery, attemptNumber, errorCode, errorMessage, statusCode) {
    const baseMs = Math.pow(2, attemptNumber) * 5000;
    const jitterMs = Math.floor(Math.random() * 2000);
    const delayMs = Math.min(baseMs + jitterMs, 3600000);
    const nextAttemptAt = new Date(Date.now() + delayMs);

    await this.prisma.webhookDelivery.update({
      where: { id: delivery.id },
      data: {
        status: 'FAILED',
        lastStatusCode: statusCode,
        lastErrorCode: errorCode,
        lastErrorMessage: errorMessage,
        nextAttemptAt,
      },
    });

    await this.queue
      .enqueueJob(
        QUEUE_NAMES.WEBHOOK_DELIVERY,
        'deliver-webhook',
        { deliveryRecordId: delivery.id, organizationId: delivery.organizationId },
        {
          jobId: `wh_${delivery.id}_a${attemptNumber + 1}`,
          delay: delayMs,
          attempts: 1,
        },
      )
      .catch(() => null);

    return { delivered: false, status: 'FAILED', retryScheduledAt: nextAttemptAt.toISOString(), errorCode };
  }
}
