import {
  BadRequestException,
  Dependencies,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { HealthService } from '../../health/health.service';
import { QueueService } from '../../queues/queue.service';
import { SmtpTransportService } from '../campaigns/smtp-transport.service';
import {
  MONITORED_QUEUES,
  sanitizePlatformErrorText,
} from './super-admin.constants';
import { SuperAdminAuthService } from './super-admin-auth.service';

@Injectable()
@Dependencies(
  PrismaService,
  HealthService,
  QueueService,
  SmtpTransportService,
  SuperAdminAuthService,
)
export class SuperAdminService {
  constructor(prismaService, healthService, queueService, smtpTransport, authService) {
    this.prisma = prismaService;
    this.health = healthService;
    this.queues = queueService;
    this.smtp = smtpTransport;
    this.auth = authService;
  }

  _parseDateRange(query = {}) {
    const filter = {};
    if (query.from) {
      const d = new Date(query.from);
      if (!Number.isNaN(d.getTime())) filter.gte = d;
    }
    if (query.to) {
      const d = new Date(query.to);
      if (!Number.isNaN(d.getTime())) filter.lte = d;
    }
    return Object.keys(filter).length > 0 ? filter : null;
  }

  async _collectQueueSnapshots() {
    const results = [];
    let totalFailed = 0;

    for (const queueName of MONITORED_QUEUES) {
      try {
        const q = this.queues.getQueue(queueName);
        if (!q) {
          results.push({ name: queueName, available: false, counts: {}, recentFailures: [] });
          continue;
        }
        const counts = await q.getJobCounts(
          'waiting',
          'active',
          'completed',
          'failed',
          'delayed',
          'paused',
        );
        totalFailed += Number(counts?.failed || 0);
        const failedJobs = await q.getJobs(['failed'], 0, 4).catch(() => []);
        results.push({
          name: queueName,
          available: true,
          counts,
          recentFailures: (failedJobs || []).map((job) => ({
            id: job.id,
            name: job.name,
            attemptsMade: job.attemptsMade,
            reason: sanitizePlatformErrorText(job.failedReason, 160),
            finishedOn: job.finishedOn || null,
          })),
        });
      } catch (err) {
        results.push({
          name: queueName,
          available: false,
          counts: {},
          error: sanitizePlatformErrorText(err?.message, 120),
          recentFailures: [],
        });
      }
    }
    return { queues: results, totalFailed };
  }

  async getDashboardMetrics(query = {}) {
    const dateRange = this._parseDateRange(query);
    const createdAtFilter = dateRange ? { createdAt: dateRange } : {};
    const occurredAtFilter = dateRange ? { occurredAt: dateRange } : {};

    const [
      totalOrganizations,
      activeOrganizations,
      suspendedOrganizations,
      totalUsers,
      activeUsers,
      totalCampaigns,
      processingCampaigns,
      emailsAcceptedBySmtp,
      emailsConfirmedDelivered,
      bounceEvents,
      complaintEvents,
      totalApiKeys,
      pendingWebhookDeliveries,
      queueSnap,
    ] = await Promise.all([
      this.prisma.organization.count({ where: { deletedAt: null, ...createdAtFilter } }),
      this.prisma.organization.count({ where: { deletedAt: null, status: 'ACTIVE' } }),
      this.prisma.organization.count({ where: { deletedAt: null, status: 'SUSPENDED' } }),
      this.prisma.user.count({ where: { deletedAt: null, ...createdAtFilter } }),
      this.prisma.user.count({ where: { deletedAt: null, status: 'ACTIVE' } }),
      this.prisma.campaign.count({ where: { deletedAt: null, ...createdAtFilter } }),
      this.prisma.campaign.count({ where: { deletedAt: null, status: { in: ['QUEUED', 'SENDING'] } } }),
      this.prisma.campaignEvent.count({ where: { eventType: 'SENT', ...occurredAtFilter } }),
      this.prisma.campaignEvent.count({ where: { eventType: 'DELIVERED', ...occurredAtFilter } }),
      this.prisma.campaignEvent.count({ where: { eventType: 'BOUNCED', ...occurredAtFilter } }),
      this.prisma.campaignEvent.count({ where: { eventType: 'COMPLAINED', ...occurredAtFilter } }),
      this.prisma.apiKey.count({ where: { status: 'ACTIVE' } }),
      this.prisma.webhookDelivery.count({ where: { status: { in: ['PENDING', 'PROCESSING'] } } }),
      this._collectQueueSnapshots(),
    ]);

    return {
      metrics: {
        totalOrganizations,
        activeOrganizations,
        suspendedOrganizations,
        totalUsers,
        activeUsers,
        totalCampaigns,
        processingCampaigns,
        emailsAcceptedBySmtp,
        emailsConfirmedDelivered,
        bounceEvents,
        complaintEvents,
        totalApiKeys,
        pendingWebhookDeliveries,
        failedBackgroundJobs: queueSnap.totalFailed,
      },
      deliveryNote:
        'SMTP-accepted emails (SENT) are tracked separately from confirmed DELIVERED events.',
      smtpEnabled: Boolean(this.smtp.getSafeConfigSummary?.()?.enabled),
      generatedAt: new Date().toISOString(),
    };
  }

  // -------------------------------------------------------------------------
  // Organization Management (NEVER deletes, NEVER exposes secrets)
  // -------------------------------------------------------------------------

  async listOrganizations(query = {}) {
    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const where = { deletedAt: null };
    if (query.status) where.status = query.status;
    if (query.planTier) where.planTier = query.planTier;
    if (query.search) {
      const term = query.search.trim();
      where.OR = [
        { name: { contains: term } },
        { slug: { contains: term } },
      ];
    }

    const orderBy =
      query.sortBy === 'name'
        ? [{ name: query.sortOrder === 'asc' ? 'asc' : 'desc' }]
        : [{ createdAt: query.sortOrder === 'asc' ? 'asc' : 'desc' }];

    const [rows, total] = await Promise.all([
      this.prisma.organization.findMany({
        where,
        orderBy,
        skip,
        take: limit,
        select: {
          id: true,
          name: true,
          slug: true,
          status: true,
          planTier: true,
          country: true,
          currency: true,
          timezone: true,
          createdAt: true,
          updatedAt: true,
          _count: {
            select: {
              members: true,
              contacts: true,
              campaigns: true,
            },
          },
          subscriptions: {
            orderBy: [{ createdAt: 'desc' }],
            take: 1,
            select: {
              id: true,
              status: true,
              billingInterval: true,
              currentPeriodEndsAt: true,
              plan: { select: { code: true, name: true } },
            },
          },
        },
      }),
      this.prisma.organization.count({ where }),
    ]);

    return {
      items: rows.map((r) => ({
        id: r.id,
        name: r.name,
        slug: r.slug,
        status: r.status,
        planTier: r.planTier,
        country: r.country,
        currency: r.currency,
        timezone: r.timezone,
        createdAt: r.createdAt,
        memberCount: r._count.members,
        contactCount: r._count.contacts,
        campaignCount: r._count.campaigns,
        subscription: r.subscriptions[0] || null,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async getOrganizationDetail(orgId) {
    const org = await this.prisma.organization.findFirst({
      where: { id: orgId, deletedAt: null },
      select: {
        id: true,
        name: true,
        slug: true,
        status: true,
        planTier: true,
        country: true,
        currency: true,
        language: true,
        timezone: true,
        billingName: true,
        billingEmail: true,
        createdAt: true,
        updatedAt: true,
        _count: {
          select: {
            members: true,
            contacts: true,
            campaigns: true,
            apiKeys: true,
            webhookSubscriptions: true,
          },
        },
        subscriptions: {
          orderBy: [{ createdAt: 'desc' }],
          take: 1,
          select: {
            id: true,
            status: true,
            billingInterval: true,
            currency: true,
            amountMinor: true,
            trialEndsAt: true,
            currentPeriodStartsAt: true,
            currentPeriodEndsAt: true,
            cancelAtPeriodEnd: true,
            plan: { select: { code: true, name: true } },
          },
        },
      },
    });
    if (!org) throw new NotFoundException('Organization not found.');
    return {
      ...org,
      counts: org._count,
      subscription: org.subscriptions[0] || null,
      _count: undefined,
      subscriptions: undefined,
    };
  }

  async setOrganizationStatus(admin, orgId, targetStatus, reason, req) {
    const existing = await this.prisma.organization.findFirst({
      where: { id: orgId, deletedAt: null },
      select: { id: true, name: true, status: true },
    });
    if (!existing) throw new NotFoundException('Organization not found.');
    if (existing.status === targetStatus) {
      throw new BadRequestException(`Organization is already ${targetStatus}.`);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const org = await tx.organization.update({
        where: { id: existing.id },
        data: { status: targetStatus },
        select: { id: true, name: true, slug: true, status: true, updatedAt: true },
      });
      await tx.platformAdminAuditLog.create({
        data: {
          platformAdminId: admin.id,
          action:
            targetStatus === 'SUSPENDED'
              ? 'ORGANIZATION_SUSPENDED'
              : 'ORGANIZATION_ACTIVATED',
          targetType: 'organization',
          targetId: existing.id,
          reason,
          ipAddress: req?.ip || null,
          userAgent:
            typeof req?.headers?.['user-agent'] === 'string'
              ? req.headers['user-agent'].slice(0, 500)
              : null,
          metadata: { previousStatus: existing.status, newStatus: targetStatus, name: existing.name },
        },
      });
      return org;
    });

    return updated;
  }

  // -------------------------------------------------------------------------
  // User Management (NEVER exposes hashes/tokens, NO password change/escalation)
  // -------------------------------------------------------------------------

  async listUsers(query = {}) {
    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const where = { deletedAt: null };
    if (query.status) where.status = query.status;
    if (query.search) {
      const term = query.search.trim();
      where.OR = [
        { email: { contains: term } },
        { firstName: { contains: term } },
        { lastName: { contains: term } },
      ];
    }

    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }],
        skip,
        take: limit,
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          status: true,
          isEmailVerified: true,
          lastLoginAt: true,
          failedLoginAttempts: true,
          lockedUntil: true,
          createdAt: true,
          memberships: {
            select: {
              organizationId: true,
              status: true,
              organization: { select: { name: true, slug: true } },
              role: { select: { name: true, slug: true } },
            },
          },
        },
      }),
      this.prisma.user.count({ where }),
    ]);

    return {
      items: rows,
      pagination: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async getUserDetail(userId) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        status: true,
        isEmailVerified: true,
        emailVerifiedAt: true,
        lastLoginAt: true,
        failedLoginAttempts: true,
        lockedUntil: true,
        createdAt: true,
        memberships: {
          select: {
            id: true,
            organizationId: true,
            status: true,
            joinedAt: true,
            organization: { select: { id: true, name: true, slug: true, status: true } },
            role: { select: { name: true, slug: true } },
          },
        },
        _count: {
          select: {
            sessions: { where: { revokedAt: null } },
          },
        },
      },
    });
    if (!user) throw new NotFoundException('User not found.');
    return { ...user, activeSessionCount: user._count.sessions, _count: undefined };
  }

  async setUserStatus(admin, userId, targetStatus, reason, req) {
    const existing = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { id: true, email: true, status: true },
    });
    if (!existing) throw new NotFoundException('User not found.');
    if (existing.status === targetStatus) {
      throw new BadRequestException(`User is already ${targetStatus}.`);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: existing.id },
        data: { status: targetStatus },
        select: { id: true, email: true, status: true, updatedAt: true },
      });

      let revokedSessions = 0;
      if (targetStatus === 'SUSPENDED') {
        const rev = await tx.session.updateMany({
          where: { userId: existing.id, revokedAt: null },
          data: { revokedAt: new Date(), revokedReason: 'PLATFORM_ADMIN_SUSPENDED' },
        });
        revokedSessions = rev.count;
      }

      await tx.platformAdminAuditLog.create({
        data: {
          platformAdminId: admin.id,
          action: targetStatus === 'SUSPENDED' ? 'USER_SUSPENDED' : 'USER_REACTIVATED',
          targetType: 'user',
          targetId: existing.id,
          reason,
          ipAddress: req?.ip || null,
          userAgent:
            typeof req?.headers?.['user-agent'] === 'string'
              ? req.headers['user-agent'].slice(0, 500)
              : null,
          metadata: { previousStatus: existing.status, newStatus: targetStatus, revokedSessions },
        },
      });
      return { ...user, revokedSessions };
    });

    return updated;
  }

  async revokeUserSessions(admin, userId, reason, req) {
    const existing = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { id: true, email: true },
    });
    if (!existing) throw new NotFoundException('User not found.');

    const res = await this.prisma.session.updateMany({
      where: { userId: existing.id, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: 'PLATFORM_ADMIN_REVOKED' },
    });

    await this.auth.logAudit({
      platformAdminId: admin.id,
      action: 'USER_SESSIONS_REVOKED',
      targetType: 'user',
      targetId: existing.id,
      reason,
      req,
      metadata: { sessionsRevoked: res.count },
    });

    return { userId: existing.id, sessionsRevoked: res.count };
  }

  // -------------------------------------------------------------------------
  // Read-Only Campaign Monitoring
  // -------------------------------------------------------------------------

  async listCampaigns(query = {}) {
    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const where = { deletedAt: null };
    if (query.status) where.status = query.status;
    if (query.organizationId) where.organizationId = query.organizationId;
    if (query.search) {
      where.name = { contains: query.search.trim() };
    }

    const [rows, total] = await Promise.all([
      this.prisma.campaign.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }],
        skip,
        take: limit,
        select: {
          id: true,
          name: true,
          subject: true,
          status: true,
          recipientCount: true,
          sentCount: true,
          deliveredCount: true,
          bouncedCount: true,
          complainedCount: true,
          unsubscribeCount: true,
          scheduledAt: true,
          completedAt: true,
          createdAt: true,
          organization: { select: { id: true, name: true, slug: true } },
        },
      }),
      this.prisma.campaign.count({ where }),
    ]);

    return {
      items: rows,
      pagination: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async getCampaignDetail(campaignId) {
    const campaign = await this.prisma.campaign.findFirst({
      where: { id: campaignId, deletedAt: null },
      select: {
        id: true,
        name: true,
        subject: true,
        fromName: true,
        fromEmail: true,
        status: true,
        recipientSource: true,
        eligibleCount: true,
        recipientCount: true,
        sentCount: true,
        deliveredCount: true,
        bouncedCount: true,
        hardBounceCount: true,
        softBounceCount: true,
        complainedCount: true,
        unsubscribeCount: true,
        failedCount: true,
        skippedCount: true,
        scheduledAt: true,
        sendingStartedAt: true,
        sendingCompletedAt: true,
        createdAt: true,
        organization: { select: { id: true, name: true, slug: true, status: true } },
      },
    });
    if (!campaign) throw new NotFoundException('Campaign not found.');
    return {
      ...campaign,
      deliveryNote:
        'sentCount reflects SMTP acceptance only; deliveredCount reflects confirmed DELIVERED events.',
    };
  }

  // -------------------------------------------------------------------------
  // SMTP, Queues, Domains, Abuse & System Health (Read-Only, Redacted)
  // -------------------------------------------------------------------------

  async getSmtpStatus() {
    const summary = this.smtp.getSafeConfigSummary();
    let connectivity = { ok: false, message: 'SMTP is disabled (SMTP_ENABLED=false).' };
    if (summary.enabled) {
      try {
        connectivity = await this.smtp.verifyConnectivity();
      } catch (err) {
        connectivity = { ok: false, message: sanitizePlatformErrorText(err?.message, 160) };
      }
    }
    return {
      configured: Boolean(summary.configured),
      enabled: Boolean(summary.enabled),
      host: summary.host || null,
      port: summary.port || null,
      secure: Boolean(summary.secure),
      connectivity: {
        ok: Boolean(connectivity?.ok),
        message: sanitizePlatformErrorText(connectivity?.message || 'Status unavailable', 160),
      },
      lastSuccessfulConnection: null,
      checkedAt: new Date().toISOString(),
    };
  }

  async getQueuesStatus() {
    const snap = await this._collectQueueSnapshots();
    return {
      queues: snap.queues,
      totalFailedJobs: snap.totalFailed,
      checkedAt: new Date().toISOString(),
    };
  }

  getDomainsStatus() {
    // Honest status: no sending-domain verification or IP reputation model exists yet.
    return {
      configured: false,
      notImplemented: true,
      sendingDomains: [],
      ipReputation: null,
      message:
        'Sending domain verification (SPF/DKIM/DMARC) and IP reputation tracking are not implemented yet. No DNS or SMTP changes are performed in Phase 10J.',
    };
  }

  async getAbuseOverview(query = {}) {
    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;
    const cat = query.category || 'all';

    const eventTypes =
      cat === 'bounces'
        ? ['BOUNCED']
        : cat === 'complaints'
          ? ['COMPLAINED']
          : cat === 'unsubscribes'
            ? ['UNSUBSCRIBED']
            : ['BOUNCED', 'COMPLAINED', 'UNSUBSCRIBED'];

    const [bounceCount, complaintCount, unsubscribeCount, suppressionCount, lockedUsers, failedPlatformLogins] =
      await Promise.all([
        this.prisma.campaignEvent.count({ where: { eventType: 'BOUNCED' } }),
        this.prisma.campaignEvent.count({ where: { eventType: 'COMPLAINED' } }),
        this.prisma.campaignEvent.count({ where: { eventType: 'UNSUBSCRIBED' } }),
        this.prisma.organizationSuppression.count(),
        this.prisma.user.count({ where: { lockedUntil: { gt: new Date() }, deletedAt: null } }),
        this.prisma.platformAdminAuditLog.count({
          where: { action: { in: ['SUPER_ADMIN_LOGIN_FAILED', 'SUPER_ADMIN_LOGIN_LOCKED'] } },
        }),
      ]);

    let items = [];
    let total = 0;

    if (cat === 'suppressions') {
      const where = query.search ? { normalizedEmail: { contains: query.search.trim().toLowerCase() } } : {};
      [items, total] = await Promise.all([
        this.prisma.organizationSuppression.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }],
          skip,
          take: limit,
          select: {
            id: true,
            organizationId: true,
            normalizedEmail: true,
            reason: true,
            source: true,
            createdAt: true,
            organization: { select: { name: true, slug: true } },
          },
        }),
        this.prisma.organizationSuppression.count({ where }),
      ]);
    } else if (cat === 'auth_failures') {
      const where = {
        action: {
          in: [
            'SUPER_ADMIN_LOGIN_FAILED',
            'SUPER_ADMIN_LOGIN_LOCKED',
            'SUPER_ADMIN_REFRESH_REPLAY_DETECTED',
          ],
        },
      };
      [items, total] = await Promise.all([
        this.prisma.platformAdminAuditLog.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }],
          skip,
          take: limit,
          select: {
            id: true,
            action: true,
            targetType: true,
            targetId: true,
            reason: true,
            ipAddress: true,
            createdAt: true,
          },
        }),
        this.prisma.platformAdminAuditLog.count({ where }),
      ]);
    } else {
      const where = {
        eventType: { in: eventTypes },
        ...(query.search ? { email: { contains: query.search.trim().toLowerCase() } } : {}),
      };
      [items, total] = await Promise.all([
        this.prisma.campaignEvent.findMany({
          where,
          orderBy: [{ occurredAt: 'desc' }],
          skip,
          take: limit,
          select: {
            id: true,
            organizationId: true,
            campaignId: true,
            email: true,
            eventType: true,
            bounceType: true,
            occurredAt: true,
            organization: { select: { name: true, slug: true } },
            campaign: { select: { name: true } },
          },
        }),
        this.prisma.campaignEvent.count({ where }),
      ]);
    }

    return {
      summary: {
        bounceCount,
        complaintCount,
        unsubscribeCount,
        suppressionCount,
        lockedUsers,
        failedPlatformLogins,
      },
      category: cat,
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
      complianceNote:
        'Suppression records and withdrawn consent cannot be removed or restored from this panel.',
    };
  }

  async getSystemHealth() {
    const backend = this.health.getBackendHealth();
    let database = { status: 'error', service: 'mysql' };
    try {
      database = await this.health.getDatabaseHealth();
    } catch {
      database = { status: 'error', service: 'mysql', message: 'Database unreachable' };
    }
    let redis = { status: 'error', service: 'redis' };
    try {
      redis = await this.health.getRedisHealth();
    } catch {
      redis = { status: 'error', service: 'redis', message: 'Redis unreachable' };
    }
    const queueSnap = await this._collectQueueSnapshots();
    const recentErrors = queueSnap.queues.flatMap((q) =>
      (q.recentFailures || []).map((f) => ({
        queue: q.name,
        jobId: f.id,
        jobName: f.name,
        reason: f.reason,
        finishedOn: f.finishedOn,
      })),
    );

    return {
      backend: {
        status: backend.status,
        uptimeSeconds: backend.uptimeSeconds,
        environment: backend.environment,
        queuesRegisteredCount: (backend.queuesRegistered || []).length,
      },
      database,
      redis: {
        status: redis.status,
        latencyMs: redis.latencyMs ?? null,
      },
      queues: queueSnap.queues.map((q) => ({
        name: q.name,
        available: q.available,
        counts: q.counts,
      })),
      recentErrors: recentErrors.slice(0, 15),
      checkedAt: new Date().toISOString(),
    };
  }

  async listAuditLogs(query = {}) {
    const page = query.page || 1;
    const limit = query.limit || 25;
    const skip = (page - 1) * limit;

    const where = {};
    if (query.action) where.action = query.action;
    if (query.targetType) where.targetType = query.targetType;
    if (query.platformAdminId) where.platformAdminId = query.platformAdminId;
    if (query.search) {
      const term = query.search.trim();
      where.OR = [
        { action: { contains: term } },
        { reason: { contains: term } },
        { targetId: { contains: term } },
      ];
    }

    const [rows, total] = await Promise.all([
      this.prisma.platformAdminAuditLog.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }],
        skip,
        take: limit,
        select: {
          id: true,
          platformAdminId: true,
          action: true,
          targetType: true,
          targetId: true,
          reason: true,
          ipAddress: true,
          userAgent: true,
          metadata: true,
          createdAt: true,
          platformAdmin: {
            select: { id: true, email: true, firstName: true, lastName: true, role: true },
          },
        },
      }),
      this.prisma.platformAdminAuditLog.count({ where }),
    ]);

    return {
      items: rows,
      pagination: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }
}
