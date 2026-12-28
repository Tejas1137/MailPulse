import {
  BadRequestException,
  Dependencies,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../database/prisma.service';
import { QueueService } from '../../queues/queue.service';
import { QUEUE_NAMES } from '../../queues/queue.constants';
import {
  API_KEY_SCOPES,
  API_SCOPE_DESCRIPTIONS,
  DEFAULT_API_RATE_LIMIT_PER_KEY,
  DEFAULT_API_RATE_LIMIT_PER_ORG,
  WEBHOOK_EVENTS,
} from './developer.constants';
import {
  encryptWebhookSecret,
  generateApiKey,
  generateWebhookSecret,
  hashApiKey,
} from './developer-crypto.util';
import { validateWebhookUrl } from './ssrf-guard.util';

@Injectable()
@Dependencies(PrismaService, ConfigService, QueueService)
export class DeveloperService {
  constructor(prismaService, configService, queueService) {
    this.prisma = prismaService;
    this.configService = configService;
    this.queue = queueService;
  }

  _getSecret() {
    return (
      this.configService.get('security.tokenHashSecret') ||
      this.configService.get('jwt.accessSecret')
    );
  }

  async _audit(organizationId, actorUserId, action, resourceType, resourceId = null, metadata = null) {
    await this.prisma.developerAuditLog
      .create({
        data: {
          organizationId,
          actorUserId: actorUserId || null,
          action,
          resourceType,
          resourceId,
          metadata,
        },
      })
      .catch(() => null);
  }

  getMetadata() {
    return {
      scopes: API_SCOPE_DESCRIPTIONS,
      allowedScopeKeys: API_KEY_SCOPES,
      webhookEvents: WEBHOOK_EVENTS,
      rateLimits: {
        perKeyPerMinute: DEFAULT_API_RATE_LIMIT_PER_KEY,
        perOrgPerMinute: DEFAULT_API_RATE_LIMIT_PER_ORG,
      },
      apiBasePath: '/api/v1/public-api',
      signatureHeaders: [
        'X-MailPulse-Signature',
        'X-MailPulse-Timestamp',
        'X-MailPulse-Delivery-Id',
        'X-MailPulse-Event',
        'X-MailPulse-Event-Id',
      ],
    };
  }

  // -------------------------------------------------------------------------
  // API Keys
  // -------------------------------------------------------------------------

  async listApiKeys(organizationId) {
    const items = await this.prisma.apiKey.findMany({
      where: { organizationId },
      orderBy: [{ createdAt: 'desc' }],
      select: {
        id: true,
        name: true,
        keyPrefix: true,
        scopes: true,
        status: true,
        requestCount: true,
        expiresAt: true,
        lastUsedAt: true,
        revokedAt: true,
        createdAt: true,
      },
    });
    return { items };
  }

  async createApiKey(organizationId, userId, dto) {
    if (dto.expiresAt && new Date(dto.expiresAt) <= new Date()) {
      throw new BadRequestException('Expiration date must be in the future.');
    }

    const { rawKey, keyPrefix } = generateApiKey();
    const keyHash = hashApiKey(rawKey, this._getSecret());
    const uniqueScopes = Array.from(new Set(dto.scopes));

    const created = await this.prisma.apiKey.create({
      data: {
        organizationId,
        createdByUserId: userId || null,
        name: dto.name,
        keyPrefix,
        keyHash,
        scopes: uniqueScopes,
        status: 'ACTIVE',
        expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
      },
      select: {
        id: true,
        name: true,
        keyPrefix: true,
        scopes: true,
        status: true,
        expiresAt: true,
        createdAt: true,
      },
    });

    await this._audit(organizationId, userId, 'API_KEY_CREATED', 'api_key', created.id, {
      name: created.name,
      keyPrefix: created.keyPrefix,
      scopes: uniqueScopes,
    });

    // Full API key returned ONCE on creation — never stored or returned again!
    return {
      ...created,
      apiKey: rawKey,
      warning: 'Store this API key securely now. It will not be displayed again.',
    };
  }

  async revokeApiKey(organizationId, userId, keyId) {
    const existing = await this.prisma.apiKey.findFirst({
      where: { id: keyId, organizationId },
      select: { id: true, name: true, keyPrefix: true, status: true },
    });
    if (!existing) throw new NotFoundException('API key not found.');

    const updated = await this.prisma.apiKey.update({
      where: { id: existing.id },
      data: {
        status: 'REVOKED',
        revokedAt: new Date(),
        revokedByUserId: userId || null,
      },
      select: {
        id: true,
        name: true,
        keyPrefix: true,
        status: true,
        revokedAt: true,
      },
    });

    await this._audit(organizationId, userId, 'API_KEY_REVOKED', 'api_key', existing.id, {
      keyPrefix: existing.keyPrefix,
    });

    return updated;
  }

  async listAuditLogs(organizationId, query = {}) {
    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;
    const [items, total] = await Promise.all([
      this.prisma.developerAuditLog.findMany({
        where: { organizationId },
        orderBy: [{ createdAt: 'desc' }],
        skip,
        take: limit,
      }),
      this.prisma.developerAuditLog.count({ where: { organizationId } }),
    ]);
    return {
      items,
      pagination: { page, limit, total, totalPages: total === 0 ? 0 : Math.ceil(total / limit) },
    };
  }

  // -------------------------------------------------------------------------
  // Outbound Webhook Subscriptions & Deliveries
  // -------------------------------------------------------------------------

  async listWebhooks(organizationId) {
    const items = await this.prisma.webhookSubscription.findMany({
      where: { organizationId, deletedAt: null },
      orderBy: [{ createdAt: 'desc' }],
      select: {
        id: true,
        name: true,
        url: true,
        secretPrefix: true,
        events: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        _count: { select: { deliveries: true } },
      },
    });
    return {
      items: items.map((w) => ({
        ...w,
        deliveryCount: w._count?.deliveries || 0,
        _count: undefined,
      })),
    };
  }

  async createWebhook(organizationId, userId, dto) {
    const isProd = this.configService.get('env') === 'production';
    const ssrf = await validateWebhookUrl(dto.url, { requireHttps: isProd });
    if (!ssrf.valid) {
      throw new BadRequestException({ code: 'INVALID_WEBHOOK_URL', message: ssrf.reason });
    }

    const { secret, secretPrefix } = generateWebhookSecret();
    const signingSecretEncrypted = encryptWebhookSecret(secret, this._getSecret());
    const uniqueEvents = Array.from(new Set(dto.events));

    const created = await this.prisma.webhookSubscription.create({
      data: {
        organizationId,
        createdByUserId: userId || null,
        updatedByUserId: userId || null,
        name: dto.name,
        url: ssrf.url,
        signingSecretEncrypted,
        secretPrefix,
        events: uniqueEvents,
        status: 'ACTIVE',
      },
      select: {
        id: true,
        name: true,
        url: true,
        secretPrefix: true,
        events: true,
        status: true,
        createdAt: true,
      },
    });

    await this._audit(organizationId, userId, 'WEBHOOK_CREATED', 'webhook', created.id, {
      name: created.name,
      events: uniqueEvents,
    });

    // Signing secret returned ONCE on creation — encrypted at rest thereafter!
    return {
      ...created,
      signingSecret: secret,
      warning: 'Store this signing secret securely now. It will not be displayed again.',
    };
  }

  async updateWebhook(organizationId, userId, webhookId, dto) {
    const existing = await this.prisma.webhookSubscription.findFirst({
      where: { id: webhookId, organizationId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('Webhook subscription not found.');

    const data = { updatedByUserId: userId || null };
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.events !== undefined) data.events = Array.from(new Set(dto.events));
    if (dto.url !== undefined) {
      const isProd = this.configService.get('env') === 'production';
      const ssrf = await validateWebhookUrl(dto.url, { requireHttps: isProd });
      if (!ssrf.valid) {
        throw new BadRequestException({ code: 'INVALID_WEBHOOK_URL', message: ssrf.reason });
      }
      data.url = ssrf.url;
    }

    const updated = await this.prisma.webhookSubscription.update({
      where: { id: existing.id },
      data,
      select: {
        id: true,
        name: true,
        url: true,
        secretPrefix: true,
        events: true,
        status: true,
        updatedAt: true,
      },
    });

    await this._audit(organizationId, userId, 'WEBHOOK_UPDATED', 'webhook', existing.id);
    return updated;
  }

  async setWebhookStatus(organizationId, userId, webhookId, status) {
    const existing = await this.prisma.webhookSubscription.findFirst({
      where: { id: webhookId, organizationId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('Webhook subscription not found.');

    const updated = await this.prisma.webhookSubscription.update({
      where: { id: existing.id },
      data: { status, updatedByUserId: userId || null },
      select: { id: true, name: true, status: true, updatedAt: true },
    });

    await this._audit(organizationId, userId, `WEBHOOK_${status}`, 'webhook', existing.id);
    return updated;
  }

  async deleteWebhook(organizationId, userId, webhookId) {
    const existing = await this.prisma.webhookSubscription.findFirst({
      where: { id: webhookId, organizationId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('Webhook subscription not found.');

    await this.prisma.webhookSubscription.update({
      where: { id: existing.id },
      data: { status: 'DISABLED', deletedAt: new Date(), updatedByUserId: userId || null },
    });

    await this._audit(organizationId, userId, 'WEBHOOK_DELETED', 'webhook', existing.id);
    return { deleted: true, webhookId: existing.id };
  }

  async listDeliveries(organizationId, webhookId, query = {}) {
    const sub = await this.prisma.webhookSubscription.findFirst({
      where: { id: webhookId, organizationId, deletedAt: null },
      select: { id: true },
    });
    if (!sub) throw new NotFoundException('Webhook subscription not found.');

    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const [items, total] = await Promise.all([
      this.prisma.webhookDelivery.findMany({
        where: { organizationId, subscriptionId: sub.id },
        orderBy: [{ createdAt: 'desc' }],
        skip,
        take: limit,
        select: {
          id: true,
          deliveryId: true,
          status: true,
          attemptCount: true,
          maxAttempts: true,
          lastStatusCode: true,
          lastResponseSnippet: true,
          lastErrorCode: true,
          lastErrorMessage: true,
          nextAttemptAt: true,
          deliveredAt: true,
          createdAt: true,
          event: { select: { eventId: true, eventType: true, occurredAt: true } },
        },
      }),
      this.prisma.webhookDelivery.count({ where: { organizationId, subscriptionId: sub.id } }),
    ]);

    return {
      items,
      pagination: { page, limit, total, totalPages: total === 0 ? 0 : Math.ceil(total / limit) },
    };
  }

  async retryDelivery(organizationId, userId, deliveryRecordId) {
    const delivery = await this.prisma.webhookDelivery.findFirst({
      where: { id: deliveryRecordId, organizationId },
      select: { id: true, status: true, subscriptionId: true },
    });
    if (!delivery) throw new NotFoundException('Webhook delivery not found.');
    if (delivery.status === 'SUCCEEDED') {
      throw new BadRequestException('Delivery already succeeded and cannot be replayed.');
    }

    await this.prisma.webhookDelivery.update({
      where: { id: delivery.id },
      data: {
        status: 'PENDING',
        attemptCount: 0,
        nextAttemptAt: null,
        lastErrorCode: null,
        lastErrorMessage: null,
      },
    });

    await this.queue
      .enqueueJob(
        QUEUE_NAMES.WEBHOOK_DELIVERY,
        'deliver-webhook',
        { deliveryRecordId: delivery.id, organizationId },
        { jobId: `wh_replay_${delivery.id}_${Date.now()}`, attempts: 1 },
      )
      .catch(() => null);

    await this._audit(organizationId, userId, 'WEBHOOK_DELIVERY_REPLAYED', 'webhook_delivery', delivery.id);
    return { queued: true, deliveryRecordId: delivery.id };
  }
}
