import { Dependencies, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { escapeCsvCell } from '../imports/spreadsheet-parser.util';

function parseDateBounds(startDate, endDate) {
  const bounds = {};
  if (typeof startDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(startDate.trim())) {
    const d = new Date(`${startDate.trim().slice(0, 10)}T00:00:00.000Z`);
    if (!Number.isNaN(d.getTime())) bounds.start = d;
  }
  if (typeof endDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(endDate.trim())) {
    const d = new Date(`${endDate.trim().slice(0, 10)}T23:59:59.999Z`);
    if (!Number.isNaN(d.getTime())) bounds.end = d;
  }
  return bounds;
}

function rate(num, den) {
  const n = Number(num || 0);
  const d = Number(den || 0);
  if (d <= 0) return null;
  return Number(((n / d) * 100).toFixed(2));
}

@Injectable()
@Dependencies(PrismaService)
export class ReportsService {
  constructor(prismaService) {
    this.prisma = prismaService;
  }

  async getOverview(organizationId, query = {}) {
    const { start, end } = parseDateBounds(query.startDate, query.endDate);
    const eventClauses = [Prisma.sql`organization_id = ${organizationId}`];
    if (start) eventClauses.push(Prisma.sql`occurred_at >= ${start}`);
    if (end) eventClauses.push(Prisma.sql`occurred_at <= ${end}`);
    const eventWhereSql = Prisma.join(eventClauses, ' AND ');

    const [aggRows, trendRows, totalCampaigns, suppressionGrouped] = await Promise.all([
      this.prisma.$queryRaw(Prisma.sql`
        SELECT
          COALESCE(SUM(CASE WHEN event_type = 'SENT' THEN 1 ELSE 0 END), 0) AS sent,
          COALESCE(SUM(CASE WHEN event_type = 'DELIVERED' THEN 1 ELSE 0 END), 0) AS delivered,
          COALESCE(SUM(CASE WHEN event_type = 'OPENED' THEN 1 ELSE 0 END), 0) AS trackedOpens,
          COUNT(DISTINCT CASE WHEN event_type = 'OPENED' THEN COALESCE(campaign_recipient_id, email) ELSE NULL END) AS uniqueTrackedOpens,
          COALESCE(SUM(CASE WHEN event_type = 'CLICKED' THEN 1 ELSE 0 END), 0) AS trackedClicks,
          COUNT(DISTINCT CASE WHEN event_type = 'CLICKED' THEN COALESCE(campaign_recipient_id, email) ELSE NULL END) AS uniqueTrackedClicks,
          COALESCE(SUM(CASE WHEN event_type = 'BOUNCED' THEN 1 ELSE 0 END), 0) AS bounced,
          COALESCE(SUM(CASE WHEN event_type = 'BOUNCED' AND bounce_type = 'HARD_BOUNCE' THEN 1 ELSE 0 END), 0) AS hardBounces,
          COALESCE(SUM(CASE WHEN event_type = 'BOUNCED' AND bounce_type = 'SOFT_BOUNCE' THEN 1 ELSE 0 END), 0) AS softBounces,
          COALESCE(SUM(CASE WHEN event_type = 'COMPLAINED' THEN 1 ELSE 0 END), 0) AS complaints,
          COALESCE(SUM(CASE WHEN event_type = 'UNSUBSCRIBED' THEN 1 ELSE 0 END), 0) AS unsubscribes,
          COALESCE(SUM(CASE WHEN event_type = 'FAILED' THEN 1 ELSE 0 END), 0) AS failed
        FROM campaign_events
        WHERE ${eventWhereSql}
      `),
      this.prisma.$queryRaw(Prisma.sql`
        SELECT
          DATE_FORMAT(occurred_at, '%Y-%m-%d') AS day,
          COALESCE(SUM(CASE WHEN event_type = 'SENT' THEN 1 ELSE 0 END), 0) AS sent,
          COALESCE(SUM(CASE WHEN event_type = 'DELIVERED' THEN 1 ELSE 0 END), 0) AS delivered,
          COALESCE(SUM(CASE WHEN event_type = 'OPENED' THEN 1 ELSE 0 END), 0) AS trackedOpens,
          COALESCE(SUM(CASE WHEN event_type = 'CLICKED' THEN 1 ELSE 0 END), 0) AS trackedClicks,
          COALESCE(SUM(CASE WHEN event_type = 'BOUNCED' THEN 1 ELSE 0 END), 0) AS bounced
        FROM campaign_events
        WHERE ${eventWhereSql}
        GROUP BY DATE_FORMAT(occurred_at, '%Y-%m-%d')
        ORDER BY day ASC
      `),
      this.prisma.campaign.count({
        where: { organizationId, deletedAt: null },
      }),
      this.prisma.organizationSuppression.groupBy({
        by: ['reason'],
        where: { organizationId },
        _count: { _all: true },
      }),
    ]);

    const suppressionsByReason = {
      UNSUBSCRIBED: 0,
      HARD_BOUNCE: 0,
      SOFT_BOUNCE_THRESHOLD: 0,
      COMPLAINT: 0,
      MANUAL: 0,
      ADMINISTRATIVE: 0,
    };
    for (const g of suppressionGrouped || []) {
      suppressionsByReason[g.reason] = g._count._all;
    }

    const a = aggRows?.[0] || {};
    const sent = Number(a.sent || 0);
    const delivered = Number(a.delivered || 0);
    const uniqueTrackedOpens = Number(a.uniqueTrackedOpens || 0);
    const uniqueTrackedClicks = Number(a.uniqueTrackedClicks || 0);

    return {
      summary: {
        totalCampaigns,
        sent,
        delivered,
        deliveryRate: rate(delivered, sent),
        trackedOpens: Number(a.trackedOpens || 0),
        uniqueTrackedOpens,
        trackedOpenRate: rate(uniqueTrackedOpens, delivered),
        trackedClicks: Number(a.trackedClicks || 0),
        uniqueTrackedClicks,
        trackedClickRate: rate(uniqueTrackedClicks, delivered),
        bounced: Number(a.bounced || 0),
        hardBounces: Number(a.hardBounces || 0),
        softBounces: Number(a.softBounces || 0),
        complaints: Number(a.complaints || 0),
        unsubscribes: Number(a.unsubscribes || 0),
        failed: Number(a.failed || 0),
      },
      suppressionsByReason,
      trend: (trendRows || []).map((r) => ({
        day: r.day,
        sent: Number(r.sent || 0),
        delivered: Number(r.delivered || 0),
        trackedOpens: Number(r.trackedOpens || 0),
        trackedClicks: Number(r.trackedClicks || 0),
        bounced: Number(r.bounced || 0),
      })),
    };
  }

  async getCampaignReportRows(organizationId, query = {}) {
    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit || 20)));
    const skip = (page - 1) * limit;
    const { start, end } = parseDateBounds(query.startDate, query.endDate);

    const where = { organizationId, deletedAt: null };
    if (query.status) where.status = query.status;
    if (start || end) {
      where.createdAt = {
        ...(start ? { gte: start } : {}),
        ...(end ? { lte: end } : {}),
      };
    }

    const [items, total] = await Promise.all([
      this.prisma.campaign.findMany({
        where,
        orderBy: [{ updatedAt: 'desc' }],
        skip,
        take: limit,
        select: {
          id: true,
          name: true,
          subject: true,
          status: true,
          eligibleCount: true,
          sentCount: true,
          deliveredCount: true,
          hardBounceCount: true,
          softBounceCount: true,
          complainedCount: true,
          trackedOpenCount: true,
          uniqueOpenCount: true,
          trackedClickCount: true,
          uniqueClickCount: true,
          unsubscribeCount: true,
          failedCount: true,
          createdAt: true,
        },
      }),
      this.prisma.campaign.count({ where }),
    ]);

    return {
      items: items.map((c) => ({
        ...c,
        deliveryRate: rate(c.deliveredCount, c.sentCount),
        trackedOpenRate: rate(c.uniqueOpenCount, c.deliveredCount),
        trackedClickRate: rate(c.uniqueClickCount, c.deliveredCount),
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async exportReportCsv(organizationId, query = {}) {
    const type = String(query.type || 'campaigns').toLowerCase();
    const { start, end } = parseDateBounds(query.startDate, query.endDate);

    if (type === 'campaigns') {
      const data = await this.getCampaignReportRows(organizationId, {
        ...query,
        page: 1,
        limit: 1000,
      });
      const lines = [
        'campaignName,status,eligible,sent,delivered,deliveryRatePct,hardBounces,softBounces,complaints,trackedOpens,uniqueTrackedOpens,trackedClicks,uniqueTrackedClicks,unsubscribes,failed',
        ...data.items.map((c) =>
          [
            escapeCsvCell(c.name),
            escapeCsvCell(c.status),
            c.eligibleCount,
            c.sentCount,
            c.deliveredCount,
            c.deliveryRate ?? '',
            c.hardBounceCount,
            c.softBounceCount,
            c.complainedCount,
            c.trackedOpenCount,
            c.uniqueOpenCount,
            c.trackedClickCount,
            c.uniqueClickCount,
            c.unsubscribeCount,
            c.failedCount,
          ].join(','),
        ),
      ];
      return { filename: 'campaigns-report.csv', csv: `\uFEFF${lines.join('\r\n')}` };
    }

    const typeFilterMap = {
      bounces: ['BOUNCED'],
      complaints: ['COMPLAINED'],
      unsubscribes: ['UNSUBSCRIBED'],
      engagement: ['OPENED', 'CLICKED'],
    };
    const eventTypes = typeFilterMap[type] || ['SENT', 'DELIVERED', 'BOUNCED', 'COMPLAINED', 'UNSUBSCRIBED'];

    const where = {
      organizationId,
      eventType: { in: eventTypes },
      ...(start || end
        ? { occurredAt: { ...(start ? { gte: start } : {}), ...(end ? { lte: end } : {}) } }
        : {}),
    };

    const rows = await this.prisma.campaignEvent.findMany({
      where,
      orderBy: [{ occurredAt: 'desc' }],
      take: 10000,
      select: {
        email: true,
        eventType: true,
        bounceType: true,
        occurredAt: true,
        campaign: { select: { name: true } },
      },
    });

    const lines = [
      'campaignName,email,eventType,bounceType,occurredAtUtc',
      ...rows.map((r) =>
        [
          escapeCsvCell(r.campaign?.name || ''),
          escapeCsvCell(r.email),
          escapeCsvCell(r.eventType),
          escapeCsvCell(r.bounceType || ''),
          escapeCsvCell(r.occurredAt ? new Date(r.occurredAt).toISOString() : ''),
        ].join(','),
      ),
    ];

    return { filename: `${type}-report.csv`, csv: `\uFEFF${lines.join('\r\n')}` };
  }
}
