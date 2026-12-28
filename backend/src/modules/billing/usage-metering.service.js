import { Dependencies, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import {
  bigIntToSafeNumberOrNull,
  computeUtcPeriodBounds,
  USAGE_METRICS,
} from './billing.constants';

@Injectable()
@Dependencies(PrismaService)
export class UsageMeteringService {
  constructor(prismaService) {
    this.prisma = prismaService;
    this.logger = new Logger(UsageMeteringService.name);
  }

  /**
   * Resolves the active UTC usage period for an organization.
   * Uses the current active/trialing/past_due subscription period when present,
   * otherwise falls back to the current UTC calendar month.
   */
  async resolveCurrentPeriod(organizationId, db = this.prisma) {
    if (db?.subscription?.findFirst) {
      const sub = await db.subscription.findFirst({
        where: {
          organizationId,
          status: { in: ['TRIALING', 'ACTIVE', 'PAST_DUE'] },
        },
        orderBy: [{ createdAt: 'desc' }],
        select: {
          id: true,
          billingInterval: true,
          currentPeriodStartsAt: true,
          currentPeriodEndsAt: true,
        },
      });
      if (sub?.currentPeriodStartsAt && sub?.currentPeriodEndsAt) {
        return {
          subscriptionId: sub.id,
          billingInterval: sub.billingInterval,
          periodStart: sub.currentPeriodStartsAt,
          periodEnd: sub.currentPeriodEndsAt,
        };
      }
    }

    const bounds = computeUtcPeriodBounds(new Date(), 'MONTHLY');
    return {
      subscriptionId: null,
      billingInterval: 'MONTHLY',
      periodStart: bounds.periodStart,
      periodEnd: bounds.periodEnd,
    };
  }

  /**
   * Records an auditable, idempotent period usage event inside (or outside) a Prisma $transaction.
   * Duplicate `idempotencyKey` values are safely ignored (zero double counting on retries!).
   */
  async recordUsageEvent(
    db,
    {
      organizationId,
      metricKey,
      quantity = 1,
      periodStart = null,
      periodEnd = null,
      sourceType,
      sourceId = null,
      idempotencyKey,
      metadata = null,
    },
  ) {
    if (!db?.usageRecord?.create || !organizationId || !metricKey || !idempotencyKey) {
      return { recorded: false, reason: 'MISSING_ARGS_OR_CLIENT' };
    }
    const bigQty = BigInt(quantity);
    if (bigQty <= 0n) {
      return { recorded: false, reason: 'NON_POSITIVE_QUANTITY' };
    }

    let start = periodStart;
    let end = periodEnd;
    if (!start || !end) {
      const period = await this.resolveCurrentPeriod(organizationId, db);
      start = period.periodStart;
      end = period.periodEnd;
    }

    try {
      const row = await db.usageRecord.create({
        data: {
          organizationId,
          metricKey,
          quantity: bigQty,
          periodStart: start,
          periodEnd: end,
          sourceType: String(sourceType || 'system').slice(0, 60),
          sourceId: sourceId ? String(sourceId).slice(0, 120) : null,
          idempotencyKey: String(idempotencyKey).slice(0, 191),
          metadata: metadata || undefined,
        },
        select: { id: true, metricKey: true, quantity: true },
      });
      return {
        recorded: true,
        duplicate: false,
        id: row.id,
        metricKey: row.metricKey,
        quantity: bigIntToSafeNumberOrNull(row.quantity),
      };
    } catch (err) {
      if (err?.code === 'P2002') {
        return { recorded: false, duplicate: true };
      }
      throw err;
    }
  }

  /**
   * Computes current snapshot usage directly from MySQL (never stale Redis-only counters).
   */
  async getSnapshotUsage(organizationId, db = this.prisma, { includePendingInvites = false } = {}) {
    const now = new Date();
    const [
      activeContacts,
      activeMembers,
      pendingInvites,
      emailTemplates,
      forms,
      landingPages,
      storageAgg,
    ] = await Promise.all([
      db.contact?.count
        ? db.contact.count({ where: { organizationId, deletedAt: null } })
        : 0,
      db.organizationMember?.count
        ? db.organizationMember.count({ where: { organizationId, status: 'ACTIVE' } })
        : 0,
      includePendingInvites && db.organizationInvitation?.count
        ? db.organizationInvitation.count({
            where: {
              organizationId,
              status: 'PENDING',
              expiresAt: { gt: now },
            },
          })
        : 0,
      db.emailTemplate?.count
        ? db.emailTemplate.count({ where: { organizationId, deletedAt: null } })
        : 0,
      db.signupForm?.count
        ? db.signupForm.count({ where: { organizationId, deletedAt: null } })
        : 0,
      db.landingPage?.count
        ? db.landingPage.count({ where: { organizationId, deletedAt: null } })
        : 0,
      db.emailTemplateAsset?.aggregate
        ? db.emailTemplateAsset.aggregate({
            where: { organizationId, deletedAt: null },
            _sum: { sizeBytes: true },
          })
        : { _sum: { sizeBytes: 0 } },
    ]);

    return {
      [USAGE_METRICS.ACTIVE_CONTACTS]: Number(activeContacts || 0),
      [USAGE_METRICS.TEAM_MEMBERS]: Number(activeMembers || 0) + Number(pendingInvites || 0),
      [USAGE_METRICS.EMAIL_TEMPLATES]: Number(emailTemplates || 0),
      [USAGE_METRICS.FORMS]: Number(forms || 0),
      [USAGE_METRICS.LANDING_PAGES]: Number(landingPages || 0),
      [USAGE_METRICS.STORAGE_BYTES]: Number(storageAgg?._sum?.sizeBytes || 0),
    };
  }

  /**
   * Computes exact usage for a single metric (live snapshot or aggregated period UsageRecords).
   */
  async getMetricUsage(organizationId, metricKey, { db = this.prisma, period = null, includePendingInvites = true } = {}) {
    if (metricKey === USAGE_METRICS.ACTIVE_CONTACTS) {
      return Number(await db.contact.count({ where: { organizationId, deletedAt: null } }));
    }
    if (metricKey === USAGE_METRICS.TEAM_MEMBERS) {
      const members = await db.organizationMember.count({
        where: { organizationId, status: 'ACTIVE' },
      });
      if (!includePendingInvites) return Number(members);
      const pending = await db.organizationInvitation.count({
        where: { organizationId, status: 'PENDING', expiresAt: { gt: new Date() } },
      });
      return Number(members) + Number(pending);
    }
    if (metricKey === USAGE_METRICS.EMAIL_TEMPLATES) {
      return Number(await db.emailTemplate.count({ where: { organizationId, deletedAt: null } }));
    }
    if (metricKey === USAGE_METRICS.FORMS) {
      return Number(await db.signupForm.count({ where: { organizationId, deletedAt: null } }));
    }
    if (metricKey === USAGE_METRICS.LANDING_PAGES) {
      return Number(await db.landingPage.count({ where: { organizationId, deletedAt: null } }));
    }
    if (metricKey === USAGE_METRICS.STORAGE_BYTES) {
      const agg = await db.emailTemplateAsset.aggregate({
        where: { organizationId, deletedAt: null },
        _sum: { sizeBytes: true },
      });
      return Number(agg?._sum?.sizeBytes || 0);
    }

    // Period-based metrics aggregated strictly from persistent UsageRecord rows
    const activePeriod = period || (await this.resolveCurrentPeriod(organizationId, db));
    const agg = await db.usageRecord.aggregate({
      where: {
        organizationId,
        metricKey,
        createdAt: {
          gte: activePeriod.periodStart,
          lt: activePeriod.periodEnd,
        },
      },
      _sum: { quantity: true },
    });
    return bigIntToSafeNumberOrNull(agg?._sum?.quantity || 0n) || 0;
  }

  /**
   * Returns a complete, auditable usage breakdown for the organization.
   * Explicitly separates SMTP-accepted `EMAILS_SENT` from confirmed `DELIVERED` events.
   */
  async getUsageSummary(organizationId) {
    const period = await this.resolveCurrentPeriod(organizationId);
    const [snapshots, groupedPeriod, deliveredEventsCount] = await Promise.all([
      this.getSnapshotUsage(organizationId, this.prisma, { includePendingInvites: true }),
      this.prisma.usageRecord.groupBy({
        by: ['metricKey'],
        where: {
          organizationId,
          createdAt: {
            gte: period.periodStart,
            lt: period.periodEnd,
          },
        },
        _sum: { quantity: true },
      }),
      this.prisma.campaignEvent.count({
        where: {
          organizationId,
          eventType: 'DELIVERED',
          occurredAt: {
            gte: period.periodStart,
            lt: period.periodEnd,
          },
        },
      }),
    ]);

    const periodCounts = {
      [USAGE_METRICS.EMAILS_SENT]: 0,
      [USAGE_METRICS.CAMPAIGN_SENDS]: 0,
      [USAGE_METRICS.API_REQUESTS]: 0,
    };
    for (const row of groupedPeriod) {
      periodCounts[row.metricKey] = bigIntToSafeNumberOrNull(row._sum?.quantity || 0n) || 0;
    }

    return {
      period: {
        billingInterval: period.billingInterval,
        start: period.periodStart,
        end: period.periodEnd,
      },
      metrics: {
        ...snapshots,
        ...periodCounts,
      },
      deliveryBreakdown: {
        emailsAcceptedBySmtp: periodCounts[USAGE_METRICS.EMAILS_SENT],
        emailsConfirmedDelivered: Number(deliveredEventsCount || 0),
        note: 'SMTP acceptance (EMAILS_SENT) is tracked separately from confirmed DELIVERED events.',
      },
    };
  }

  async getUsageHistory(organizationId, query = {}) {
    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit || 25)));
    const skip = (page - 1) * limit;

    const where = { organizationId };
    if (query.metricKey) {
      where.metricKey = query.metricKey;
    }

    const [rows, total] = await Promise.all([
      this.prisma.usageRecord.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }],
        skip,
        take: limit,
        select: {
          id: true,
          metricKey: true,
          quantity: true,
          periodStart: true,
          periodEnd: true,
          sourceType: true,
          sourceId: true,
          idempotencyKey: true,
          metadata: true,
          createdAt: true,
        },
      }),
      this.prisma.usageRecord.count({ where }),
    ]);

    return {
      items: rows.map((r) => ({
        ...r,
        quantity: bigIntToSafeNumberOrNull(r.quantity),
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }
}
