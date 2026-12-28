import { Dependencies, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { escapeCsvCell } from '../imports/spreadsheet-parser.util';

function computeRate(numerator, denominator) {
  const num = Number(numerator || 0);
  const den = Number(denominator || 0);
  if (den <= 0) return null;
  return Number(((num / den) * 100).toFixed(2));
}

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

@Injectable()
@Dependencies(PrismaService)
export class CampaignAnalyticsService {
  constructor(prismaService) {
    this.prisma = prismaService;
  }

  async getCampaignAnalytics(organizationId, campaignId, query = {}) {
    const campaign = await this.prisma.campaign.findFirst({
      where: { id: campaignId, organizationId, deletedAt: null },
      select: {
        id: true,
        name: true,
        status: true,
        recipientCount: true,
        eligibleCount: true,
        sentCount: true,
        deliveredCount: true,
        bouncedCount: true,
        hardBounceCount: true,
        softBounceCount: true,
        complainedCount: true,
        trackedOpenCount: true,
        uniqueOpenCount: true,
        trackedClickCount: true,
        uniqueClickCount: true,
        unsubscribeCount: true,
        failedCount: true,
        skippedCount: true,
        sendingStartedAt: true,
        sendingCompletedAt: true,
      },
    });
    if (!campaign) throw new NotFoundException('Campaign not found.');

    const { start, end } = parseDateBounds(query.startDate, query.endDate);
    const clauses = [
      Prisma.sql`organization_id = ${organizationId}`,
      Prisma.sql`campaign_id = ${campaignId}`,
    ];
    if (start) clauses.push(Prisma.sql`occurred_at >= ${start}`);
    if (end) clauses.push(Prisma.sql`occurred_at <= ${end}`);
    const whereSql = Prisma.join(clauses, ' AND ');

    const [queuedCount, trendRows, bounceRows, recentEvents] = await Promise.all([
      this.prisma.campaignRecipient.count({
        where: {
          organizationId,
          campaignId,
          status: { in: ['PENDING', 'QUEUED', 'SENDING'] },
        },
      }),
      this.prisma.$queryRaw(Prisma.sql`
        SELECT
          DATE_FORMAT(occurred_at, '%Y-%m-%d') AS day,
          COALESCE(SUM(CASE WHEN event_type = 'SENT' THEN 1 ELSE 0 END), 0) AS sent,
          COALESCE(SUM(CASE WHEN event_type = 'DELIVERED' THEN 1 ELSE 0 END), 0) AS delivered,
          COALESCE(SUM(CASE WHEN event_type = 'OPENED' THEN 1 ELSE 0 END), 0) AS trackedOpens,
          COALESCE(SUM(CASE WHEN event_type = 'CLICKED' THEN 1 ELSE 0 END), 0) AS trackedClicks,
          COALESCE(SUM(CASE WHEN event_type = 'BOUNCED' THEN 1 ELSE 0 END), 0) AS bounced
        FROM campaign_events
        WHERE ${whereSql}
        GROUP BY DATE_FORMAT(occurred_at, '%Y-%m-%d')
        ORDER BY day ASC
      `),
      this.prisma.$queryRaw(Prisma.sql`
        SELECT
          COALESCE(bounce_type, 'UNKNOWN_BOUNCE') AS bounceType,
          COUNT(*) AS count
        FROM campaign_events
        WHERE ${whereSql} AND event_type = 'BOUNCED'
        GROUP BY COALESCE(bounce_type, 'UNKNOWN_BOUNCE')
      `),
      this.prisma.campaignEvent.findMany({
        where: {
          organizationId,
          campaignId,
          ...(start || end
            ? { occurredAt: { ...(start ? { gte: start } : {}), ...(end ? { lte: end } : {}) } }
            : {}),
        },
        orderBy: [{ occurredAt: 'desc' }],
        take: 20,
        select: {
          id: true,
          email: true,
          eventType: true,
          bounceType: true,
          metadata: true,
          occurredAt: true,
        },
      }),
    ]);

    const bounceBreakdown = {
      HARD_BOUNCE: 0,
      SOFT_BOUNCE: 0,
      UNKNOWN_BOUNCE: 0,
    };
    for (const row of bounceRows || []) {
      bounceBreakdown[row.bounceType] = Number(row.count || 0);
    }

    const deliveryRate = computeRate(campaign.deliveredCount, campaign.sentCount);
    const trackedOpenRate = computeRate(campaign.uniqueOpenCount, campaign.deliveredCount);
    const trackedClickRate = computeRate(campaign.uniqueClickCount, campaign.deliveredCount);

    return {
      campaign: {
        id: campaign.id,
        name: campaign.name,
        status: campaign.status,
      },
      summary: {
        totalRecipients: campaign.recipientCount,
        eligibleRecipients: campaign.eligibleCount,
        queued: queuedCount,
        sent: campaign.sentCount,
        delivered: campaign.deliveredCount,
        deliveryRate,
        deliveryRateNote:
          deliveryRate === null
            ? 'Unavailable until emails are sent and delivery events are received.'
            : 'Delivered / Sent × 100',
        hardBounces: campaign.hardBounceCount,
        softBounces: campaign.softBounceCount,
        totalBounces: campaign.bouncedCount,
        complaints: campaign.complainedCount,
        trackedOpens: campaign.trackedOpenCount,
        uniqueTrackedOpens: campaign.uniqueOpenCount,
        trackedOpenRate,
        trackedOpenRateNote:
          trackedOpenRate === null
            ? 'Unavailable until delivery events are recorded.'
            : 'Unique Tracked Opens / Delivered × 100 (image blocking & privacy proxies may affect accuracy)',
        trackedClicks: campaign.trackedClickCount,
        uniqueTrackedClicks: campaign.uniqueClickCount,
        trackedClickRate,
        trackedClickRateNote:
          trackedClickRate === null
            ? 'Unavailable until delivery events are recorded.'
            : 'Unique Tracked Clicks / Delivered × 100 (automated link scanners may affect accuracy)',
        unsubscribes: campaign.unsubscribeCount,
        failed: campaign.failedCount,
        skipped: campaign.skippedCount,
      },
      bounceBreakdown,
      trend: (trendRows || []).map((r) => ({
        day: r.day,
        sent: Number(r.sent || 0),
        delivered: Number(r.delivered || 0),
        trackedOpens: Number(r.trackedOpens || 0),
        trackedClicks: Number(r.trackedClicks || 0),
        bounced: Number(r.bounced || 0),
      })),
      recentEvents,
      disclaimers: {
        opens: 'Tracked opens rely on a 1×1 pixel and do not guarantee a confirmed human open due to image blocking and email privacy proxies.',
        clicks: 'Tracked clicks may include requests from automated email security link scanners.',
        delivery: 'SMTP acceptance records SENT status only. DELIVERED requires an authenticated delivery event.',
      },
    };
  }

  async getCampaignActivity(organizationId, campaignId, query = {}) {
    const campaign = await this.prisma.campaign.findFirst({
      where: { id: campaignId, organizationId, deletedAt: null },
      select: { id: true },
    });
    if (!campaign) throw new NotFoundException('Campaign not found.');

    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit || 20)));
    const skip = (page - 1) * limit;
    const { start, end } = parseDateBounds(query.startDate, query.endDate);

    const where = {
      organizationId,
      campaignId,
    };
    if (query.eventType) where.eventType = query.eventType;
    if (query.search) where.email = { contains: String(query.search).trim().toLowerCase() };
    if (start || end) {
      where.occurredAt = {
        ...(start ? { gte: start } : {}),
        ...(end ? { lte: end } : {}),
      };
    }

    const [items, total] = await Promise.all([
      this.prisma.campaignEvent.findMany({
        where,
        orderBy: [{ occurredAt: 'desc' }],
        skip,
        take: limit,
        select: {
          id: true,
          email: true,
          eventType: true,
          bounceType: true,
          providerMessageId: true,
          metadata: true,
          occurredAt: true,
          receivedAt: true,
        },
      }),
      this.prisma.campaignEvent.count({ where }),
    ]);

    return {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async exportCampaignAnalyticsCsv(organizationId, campaignId, query = {}) {
    const analytics = await this.getCampaignAnalytics(organizationId, campaignId, query);
    const { start, end } = parseDateBounds(query.startDate, query.endDate);

    const where = { organizationId, campaignId };
    if (start || end) {
      where.occurredAt = {
        ...(start ? { gte: start } : {}),
        ...(end ? { lte: end } : {}),
      };
    }

    const events = await this.prisma.campaignEvent.findMany({
      where,
      orderBy: [{ occurredAt: 'desc' }],
      take: 10000,
      select: {
        email: true,
        eventType: true,
        bounceType: true,
        occurredAt: true,
      },
    });

    const lines = [
      'email,eventType,bounceType,occurredAtUtc',
      ...events.map((e) =>
        [
          escapeCsvCell(e.email),
          escapeCsvCell(e.eventType),
          escapeCsvCell(e.bounceType || ''),
          escapeCsvCell(e.occurredAt ? new Date(e.occurredAt).toISOString() : ''),
        ].join(','),
      ),
    ];

    return {
      filename: `campaign-analytics-${analytics.campaign.id.slice(0, 8)}.csv`,
      csv: `\uFEFF${lines.join('\r\n')}`,
    };
  }

  async getContactActivity(organizationId, contactId, query = {}) {
    const contact = await this.prisma.contact.findFirst({
      where: { id: contactId, organizationId, deletedAt: null },
      select: { id: true, email: true },
    });
    if (!contact) throw new NotFoundException('Contact not found.');

    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit || 20)));
    const skip = (page - 1) * limit;

    const where = { organizationId, contactId };
    if (query.eventType) where.eventType = query.eventType;

    const [items, total] = await Promise.all([
      this.prisma.campaignEvent.findMany({
        where,
        orderBy: [{ occurredAt: 'desc' }],
        skip,
        take: limit,
        select: {
          id: true,
          campaignId: true,
          eventType: true,
          bounceType: true,
          metadata: true,
          occurredAt: true,
          campaign: { select: { name: true } },
        },
      }),
      this.prisma.campaignEvent.count({ where }),
    ]);

    return {
      items: items.map((e) => ({
        id: e.id,
        campaignId: e.campaignId,
        campaignName: e.campaign?.name || 'Campaign',
        eventType: e.eventType,
        bounceType: e.bounceType,
        metadata: e.metadata,
        occurredAt: e.occurredAt,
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
