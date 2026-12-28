import {
  BadRequestException,
  ConflictException,
  Dependencies,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { buildCampaignBaseWhereSql } from './campaign-eligibility.util';
import { CampaignAnalyticsService } from './campaign-analytics.service';
import { buildCampaignOptimizations } from './campaign-optimization.util';
import {
  allocateContactToVariant,
  evaluateRuleBasedWinner,
} from './experiment-allocation.util';
import { validateAndResolveFilterConfig } from '../segments/segments.schemas';
import { buildSegmentWhereSql } from '../segments/segment-query-builder.util';
import { REJECTED_SUB_STATUSES } from '../email-verifier/email-verifier.constants';

const EXPERIMENT_SELECT = Object.freeze({
  id: true,
  organizationId: true,
  campaignId: true,
  createdByUserId: true,
  updatedByUserId: true,
  name: true,
  description: true,
  testType: true,
  status: true,
  winningMetric: true,
  selectionMode: true,
  minSampleSize: true,
  minObservationHours: true,
  includeCatchAll: true,
  winningVariantId: true,
  winnerSelectionMethod: true,
  winnerMetricValue: true,
  winnerSelectedAt: true,
  winnerSelectedByUserId: true,
  winnerNotes: true,
  startedAt: true,
  completedAt: true,
  cancelledAt: true,
  version: true,
  createdAt: true,
  updatedAt: true,
  variants: {
    orderBy: [{ isControl: 'desc' }, { name: 'asc' }],
    select: {
      id: true,
      name: true,
      trafficPercent: true,
      subject: true,
      senderName: true,
      templateId: true,
      isControl: true,
      template: {
        select: {
          id: true,
          name: true,
          status: true,
        },
      },
    },
  },
});

function rate(num, den) {
  const n = Number(num || 0);
  const d = Number(den || 0);
  if (d <= 0) return null;
  return Number(((n / d) * 100).toFixed(2));
}

@Injectable()
@Dependencies(PrismaService, CampaignAnalyticsService)
export class ExperimentsService {
  constructor(prismaService, analyticsService) {
    this.prisma = prismaService;
    this.analytics = analyticsService;
  }

  async _requireCampaign(organizationId, campaignId) {
    const campaign = await this.prisma.campaign.findFirst({
      where: { id: campaignId, organizationId, deletedAt: null },
      select: {
        id: true,
        name: true,
        status: true,
        recipientSource: true,
        recipientConfig: true,
        subject: true,
        fromName: true,
        templateId: true,
      },
    });
    if (!campaign) throw new NotFoundException('Campaign not found.');
    return campaign;
  }

  async _requireExperiment(organizationId, experimentId) {
    const exp = await this.prisma.campaignExperiment.findFirst({
      where: { id: experimentId, organizationId, deletedAt: null },
      select: EXPERIMENT_SELECT,
    });
    if (!exp) throw new NotFoundException('Experiment not found.');
    return exp;
  }

  async _validateVariantTemplatesAndContent(organizationId, testType, variants = []) {
    for (const v of variants) {
      if (v.templateId) {
        const tpl = await this.prisma.emailTemplate.findFirst({
          where: { id: v.templateId, organizationId, deletedAt: null },
          select: { id: true, status: true },
        });
        if (!tpl) {
          throw new NotFoundException(`Template for variant "${v.name}" was not found in this organization.`);
        }
        if (tpl.status === 'ARCHIVED') {
          throw new BadRequestException(`Variant "${v.name}" references an archived template.`);
        }
      }

      if (testType === 'SUBJECT_LINE' && (!v.subject || !v.subject.trim())) {
        throw new BadRequestException(`Variant "${v.name}" must specify a subject line.`);
      }
      if (testType === 'SENDER_NAME' && (!v.senderName || !v.senderName.trim())) {
        throw new BadRequestException(`Variant "${v.name}" must specify a sender name.`);
      }
      if (testType === 'EMAIL_TEMPLATE' && !v.templateId) {
        throw new BadRequestException(`Variant "${v.name}" must select an email template.`);
      }
    }
  }

  async _getEligibleContactsForAllocation(organizationId, campaign, includeCatchAll) {
    let segmentWhereSql = null;
    if (campaign.recipientSource === 'SEGMENT' && campaign.recipientConfig?.segmentId) {
      const segment = await this.prisma.segment.findFirst({
        where: { id: campaign.recipientConfig.segmentId, organizationId, deletedAt: null },
        select: { filterConfig: true },
      });
      if (segment) {
        const defs = await this.prisma.customFieldDefinition.findMany({
          where: { organizationId },
          select: { id: true, name: true, key: true, fieldType: true, options: true },
        });
        const { resolved } = validateAndResolveFilterConfig(segment.filterConfig, defs);
        segmentWhereSql = buildSegmentWhereSql(organizationId, resolved);
      }
    }

    const baseWhereSql = buildCampaignBaseWhereSql({
      organizationId,
      recipientSource: campaign.recipientSource,
      listId:
        campaign.recipientSource === 'CONTACT_LIST'
          ? campaign.recipientConfig?.listId || null
          : null,
      segmentWhereSql,
    });

    const allowedStatuses = includeCatchAll ? ['VALID', 'CATCH_ALL'] : ['VALID'];
    const statusList = Prisma.join(allowedStatuses.map((s) => Prisma.sql`${s}`));
    const rejectedSubList = Prisma.join(
      Array.from(REJECTED_SUB_STATUSES).map((s) => Prisma.sql`${s}`),
    );

    const rows = await this.prisma.$queryRaw(Prisma.sql`
      SELECT
        c.id,
        c.email,
        ev.status AS verificationStatus
      FROM contacts c
      INNER JOIN email_verifications ev
        ON ev.organization_id = ${organizationId}
        AND ev.normalized_email = LOWER(TRIM(c.email))
        AND ev.expires_at > UTC_TIMESTAMP()
        AND ev.status IN (${statusList})
        AND (ev.sub_status IS NULL OR ev.sub_status NOT IN (${rejectedSubList}))
      LEFT JOIN organization_suppressions sup
        ON sup.organization_id = ${organizationId}
        AND sup.normalized_email = LOWER(TRIM(c.email))
      WHERE ${baseWhereSql}
        AND c.consent_status = 'GRANTED'
        AND c.status NOT IN ('UNSUBSCRIBED', 'BOUNCED', 'COMPLAINED')
        AND c.verified_at IS NOT NULL
        AND sup.id IS NULL
      ORDER BY c.id ASC
    `);

    return rows || [];
  }

  async listExperiments(organizationId, campaignId) {
    await this._requireCampaign(organizationId, campaignId);
    return this.prisma.campaignExperiment.findMany({
      where: { organizationId, campaignId, deletedAt: null },
      select: EXPERIMENT_SELECT,
      orderBy: [{ createdAt: 'desc' }],
    });
  }

  async getExperimentById(organizationId, experimentId) {
    return this._requireExperiment(organizationId, experimentId);
  }

  async createExperiment(currentUser, campaignId, dto) {
    const { organizationId, userId } = currentUser;
    await this._requireCampaign(organizationId, campaignId);
    await this._validateVariantTemplatesAndContent(organizationId, dto.testType, dto.variants);

    return this.prisma.$transaction(async (tx) => {
      const exp = await tx.campaignExperiment.create({
        data: {
          organizationId,
          campaignId,
          createdByUserId: userId,
          updatedByUserId: userId,
          name: dto.name,
          description: dto.description ?? null,
          testType: dto.testType,
          status: 'DRAFT',
          winningMetric: dto.winningMetric || 'UNIQUE_CLICK_RATE',
          selectionMode: dto.selectionMode || 'MANUAL',
          minSampleSize: dto.minSampleSize ?? 50,
          minObservationHours: dto.minObservationHours ?? 24,
          includeCatchAll: dto.includeCatchAll !== false,
        },
      });

      await tx.campaignExperimentVariant.createMany({
        data: dto.variants.map((v, idx) => ({
          organizationId,
          experimentId: exp.id,
          campaignId,
          name: v.name.trim(),
          trafficPercent: v.trafficPercent,
          subject: v.subject ?? null,
          senderName: v.senderName ?? null,
          templateId: v.templateId ?? null,
          isControl: idx === 0 ? (v.isControl ?? true) : Boolean(v.isControl),
        })),
      });

      return tx.campaignExperiment.findFirst({
        where: { id: exp.id, organizationId },
        select: EXPERIMENT_SELECT,
      });
    });
  }

  async updateExperiment(currentUser, experimentId, dto) {
    const { organizationId, userId } = currentUser;
    const existing = await this._requireExperiment(organizationId, experimentId);

    if (!['DRAFT', 'READY'].includes(existing.status)) {
      throw new BadRequestException(
        `Experiment in status ${existing.status} cannot be edited.`,
      );
    }

    if (dto.expectedVersion !== undefined && existing.version !== dto.expectedVersion) {
      throw new ConflictException({
        code: 'VERSION_CONFLICT',
        message: 'Experiment was updated elsewhere. Reload and try again.',
      });
    }

    const nextTestType = dto.testType || existing.testType;
    if (dto.variants) {
      await this._validateVariantTemplatesAndContent(organizationId, nextTestType, dto.variants);
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.campaignExperiment.updateMany({
        where: {
          id: existing.id,
          organizationId,
          deletedAt: null,
          version: dto.expectedVersion ?? existing.version,
        },
        data: {
          updatedByUserId: userId,
          name: dto.name ?? existing.name,
          description: dto.description !== undefined ? dto.description : existing.description,
          testType: nextTestType,
          winningMetric: dto.winningMetric ?? existing.winningMetric,
          selectionMode: dto.selectionMode ?? existing.selectionMode,
          minSampleSize: dto.minSampleSize ?? existing.minSampleSize,
          minObservationHours: dto.minObservationHours ?? existing.minObservationHours,
          includeCatchAll:
            dto.includeCatchAll !== undefined ? dto.includeCatchAll : existing.includeCatchAll,
          status: 'DRAFT',
          version: { increment: 1 },
        },
      });
      if (updated.count === 0) {
        throw new ConflictException('Experiment was modified concurrently.');
      }

      if (dto.variants) {
        await tx.campaignExperimentVariant.deleteMany({
          where: { experimentId: existing.id, organizationId },
        });
        await tx.campaignExperimentVariant.createMany({
          data: dto.variants.map((v, idx) => ({
            organizationId,
            experimentId: existing.id,
            campaignId: existing.campaignId,
            name: v.name.trim(),
            trafficPercent: v.trafficPercent,
            subject: v.subject ?? null,
            senderName: v.senderName ?? null,
            templateId: v.templateId ?? null,
            isControl: idx === 0 ? (v.isControl ?? true) : Boolean(v.isControl),
          })),
        });
      }

      return tx.campaignExperiment.findFirst({
        where: { id: existing.id, organizationId },
        select: EXPERIMENT_SELECT,
      });
    });
  }

  async validateExperiment(organizationId, experimentId, { markReady = false } = {}) {
    const exp = await this._requireExperiment(organizationId, experimentId);
    const campaign = await this._requireCampaign(organizationId, exp.campaignId);
    const errors = [];
    const warnings = [];

    if (!exp.variants || exp.variants.length < 2) {
      errors.push('At least 2 variants are required.');
    }
    const trafficSum = (exp.variants || []).reduce((s, v) => s + Number(v.trafficPercent || 0), 0);
    if (trafficSum !== 100) {
      errors.push(`Traffic distribution must sum to 100% (currently ${trafficSum}%).`);
    }

    try {
      await this._validateVariantTemplatesAndContent(organizationId, exp.testType, exp.variants);
    } catch (err) {
      errors.push(err.message);
    }

    const eligibleContacts = await this._getEligibleContactsForAllocation(
      organizationId,
      campaign,
      exp.includeCatchAll,
    );
    const catchAllCount = eligibleContacts.filter((c) => c.verificationStatus === 'CATCH_ALL').length;
    if (catchAllCount > 0) {
      warnings.push(
        `${catchAllCount} eligible recipient(s) use catch-all domains (higher bounce risk).`,
      );
    }

    // Preview deterministic allocation counts (without persisting or sending!)
    const distribution = {};
    for (const v of exp.variants) {
      distribution[v.id] = { variantId: v.id, name: v.name, trafficPercent: v.trafficPercent, assignedPreview: 0 };
    }
    for (const contact of eligibleContacts) {
      const { variant } = allocateContactToVariant(exp.id, contact.id, exp.variants);
      distribution[variant.id].assignedPreview += 1;
    }

    const ready = errors.length === 0;
    let updatedExp = exp;
    if (markReady && ready && exp.status === 'DRAFT') {
      updatedExp = await this.prisma.campaignExperiment.update({
        where: { id: exp.id },
        data: { status: 'READY', version: { increment: 1 } },
        select: EXPERIMENT_SELECT,
      });
    }

    return {
      ready,
      errors,
      warnings,
      eligibleTotal: eligibleContacts.length,
      catchAllCount,
      distributionPreview: Object.values(distribution),
      experiment: updatedExp,
    };
  }

  /**
   * Transitions experiment to RUNNING in safe NON-SENDING mode (SMTP_ENABLED=false).
   * Persists deterministic recipient-to-variant assignments; NEVER marks recipients SENT.
   */
  async startExperiment(currentUser, experimentId) {
    const { organizationId, userId } = currentUser;
    const exp = await this._requireExperiment(organizationId, experimentId);
    if (!['DRAFT', 'READY'].includes(exp.status)) {
      throw new BadRequestException(`Experiment in status ${exp.status} cannot be started.`);
    }

    const check = await this.validateExperiment(organizationId, experimentId, { markReady: false });
    if (!check.ready) {
      throw new BadRequestException({
        code: 'EXPERIMENT_INVALID',
        message: check.errors[0] || 'Experiment validation failed.',
        errors: check.errors,
      });
    }

    const campaign = await this._requireCampaign(organizationId, exp.campaignId);
    const eligibleContacts = await this._getEligibleContactsForAllocation(
      organizationId,
      campaign,
      exp.includeCatchAll,
    );

    const assignments = eligibleContacts.map((contact) => {
      const { variant, allocationHash } = allocateContactToVariant(
        exp.id,
        contact.id,
        exp.variants,
      );
      return {
        organizationId,
        experimentId: exp.id,
        campaignId: exp.campaignId,
        variantId: variant.id,
        contactId: contact.id,
        emailSnapshot: contact.email,
        allocationHash,
      };
    });

    const updated = await this.prisma.$transaction(async (tx) => {
      if (assignments.length > 0) {
        await tx.campaignExperimentAssignment.createMany({
          data: assignments,
          skipDuplicates: true,
        });
      }
      const res = await tx.campaignExperiment.updateMany({
        where: {
          id: exp.id,
          organizationId,
          status: { in: ['DRAFT', 'READY'] },
          version: exp.version,
        },
        data: {
          status: 'RUNNING',
          startedAt: new Date(),
          updatedByUserId: userId,
          version: { increment: 1 },
        },
      });
      if (res.count === 0) {
        throw new ConflictException('Experiment was started or modified concurrently.');
      }
      return tx.campaignExperiment.findFirst({
        where: { id: exp.id, organizationId },
        select: EXPERIMENT_SELECT,
      });
    });

    return {
      experiment: updated,
      assignedCount: assignments.length,
      catchAllCount: check.catchAllCount,
      sendingNotice:
        'Experiment started in non-sending mode (SMTP_ENABLED=false). Recipients are deterministically assigned to variants; NO emails were sent and NO recipients were marked SENT.',
    };
  }

  async completeExperiment(currentUser, experimentId) {
    const { organizationId, userId } = currentUser;
    const exp = await this._requireExperiment(organizationId, experimentId);
    if (exp.status !== 'RUNNING') {
      throw new BadRequestException(`Only RUNNING experiments can be completed (current: ${exp.status}).`);
    }
    return this.prisma.campaignExperiment.update({
      where: { id: exp.id },
      data: {
        status: 'COMPLETED',
        completedAt: new Date(),
        updatedByUserId: userId,
        version: { increment: 1 },
      },
      select: EXPERIMENT_SELECT,
    });
  }

  async cancelExperiment(currentUser, experimentId) {
    const { organizationId, userId } = currentUser;
    const exp = await this._requireExperiment(organizationId, experimentId);
    if (['COMPLETED', 'CANCELLED'].includes(exp.status)) {
      throw new BadRequestException(`Experiment in status ${exp.status} cannot be cancelled.`);
    }
    return this.prisma.campaignExperiment.update({
      where: { id: exp.id },
      data: {
        status: 'CANCELLED',
        cancelledAt: new Date(),
        updatedByUserId: userId,
        version: { increment: 1 },
      },
      select: EXPERIMENT_SELECT,
    });
  }

  /**
   * Computes real DB-backed variant performance metrics from `campaign_events`.
   * Zero fabricated stats — missing data yields null rates and `Not enough data`.
   */
  async getExperimentResults(organizationId, experimentId) {
    const exp = await this._requireExperiment(organizationId, experimentId);

    const [assignedGrouped, eventRows] = await Promise.all([
      this.prisma.campaignExperimentAssignment.groupBy({
        by: ['variantId'],
        where: { organizationId, experimentId: exp.id },
        _count: { _all: true },
      }),
      this.prisma.$queryRaw(Prisma.sql`
        SELECT
          variant_id AS variantId,
          COALESCE(SUM(CASE WHEN event_type = 'SENT' THEN 1 ELSE 0 END), 0) AS sent,
          COALESCE(SUM(CASE WHEN event_type = 'DELIVERED' THEN 1 ELSE 0 END), 0) AS delivered,
          COALESCE(SUM(CASE WHEN event_type = 'OPENED' THEN 1 ELSE 0 END), 0) AS trackedOpens,
          COUNT(DISTINCT CASE WHEN event_type = 'OPENED' THEN COALESCE(campaign_recipient_id, email) ELSE NULL END) AS uniqueTrackedOpens,
          COALESCE(SUM(CASE WHEN event_type = 'CLICKED' THEN 1 ELSE 0 END), 0) AS trackedClicks,
          COUNT(DISTINCT CASE WHEN event_type = 'CLICKED' THEN COALESCE(campaign_recipient_id, email) ELSE NULL END) AS uniqueTrackedClicks,
          COALESCE(SUM(CASE WHEN event_type = 'BOUNCED' THEN 1 ELSE 0 END), 0) AS bounced
        FROM campaign_events
        WHERE organization_id = ${organizationId}
          AND campaign_id = ${exp.campaignId}
          AND variant_id IS NOT NULL
        GROUP BY variant_id
      `),
    ]);

    const assignedMap = new Map(assignedGrouped.map((g) => [g.variantId, g._count._all]));
    const eventMap = new Map((eventRows || []).map((r) => [r.variantId, r]));

    const variantResults = exp.variants.map((v) => {
      const ev = eventMap.get(v.id) || {};
      const sent = Number(ev.sent || 0);
      const delivered = Number(ev.delivered || 0);
      const uniqueTrackedOpens = Number(ev.uniqueTrackedOpens || 0);
      const uniqueTrackedClicks = Number(ev.uniqueTrackedClicks || 0);
      return {
        id: v.id,
        name: v.name,
        isControl: v.isControl,
        trafficPercent: v.trafficPercent,
        subject: v.subject,
        senderName: v.senderName,
        templateId: v.templateId,
        assignedCount: assignedMap.get(v.id) || 0,
        sent,
        delivered,
        bounced: Number(ev.bounced || 0),
        trackedOpens: Number(ev.trackedOpens || 0),
        uniqueTrackedOpens,
        trackedClicks: Number(ev.trackedClicks || 0),
        uniqueTrackedClicks,
        deliveryRate: rate(delivered, sent),
        trackedOpenRate: rate(uniqueTrackedOpens, delivered),
        uniqueClickRate: rate(uniqueTrackedClicks, delivered),
      };
    });

    const ruleEvaluation = evaluateRuleBasedWinner({
      experiment: exp,
      variantResults,
    });

    return {
      experiment: exp,
      variants: variantResults,
      winnerEvaluation: ruleEvaluation,
      disclaimers: {
        opens: 'Tracked opens do not confirm human activity due to image blocking and email privacy proxies.',
        clicks: 'Tracked clicks may include automated security link scanners.',
        dataStatus: ruleEvaluation.canSelect ? 'DATA_SUFFICIENT' : 'NOT_ENOUGH_DATA',
      },
    };
  }

  async selectWinner(currentUser, experimentId, dto = {}) {
    const { organizationId, userId } = currentUser;
    const results = await this.getExperimentResults(organizationId, experimentId);
    const exp = results.experiment;

    if (exp.status === 'CANCELLED') {
      throw new BadRequestException('Cannot select a winner for a cancelled experiment.');
    }

    const mode = dto.mode || exp.selectionMode || 'MANUAL';

    if (mode === 'RULE_BASED') {
      if (!results.winnerEvaluation.canSelect || !results.winnerEvaluation.winner) {
        throw new BadRequestException({
          code: results.winnerEvaluation.reasonCode,
          message: results.winnerEvaluation.message,
        });
      }
      const w = results.winnerEvaluation.winner;
      return this.prisma.campaignExperiment.update({
        where: { id: exp.id },
        data: {
          winningVariantId: w.variantId,
          winnerSelectionMethod: 'RULE_BASED',
          winnerMetricValue: w.metricValue,
          winnerSelectedAt: new Date(),
          winnerSelectedByUserId: userId,
          winnerNotes: dto.notes || results.winnerEvaluation.message,
          status: 'COMPLETED',
          completedAt: exp.completedAt || new Date(),
          version: { increment: 1 },
        },
        select: EXPERIMENT_SELECT,
      });
    }

    // MANUAL winner selection (auditable)
    if (!dto.variantId) {
      throw new BadRequestException('variantId is required for manual winner selection.');
    }
    const targetVariant = results.variants.find((v) => v.id === dto.variantId);
    if (!targetVariant) {
      throw new NotFoundException('Selected variant does not belong to this experiment.');
    }

    const metricKey =
      exp.winningMetric === 'DELIVERY_RATE'
        ? 'deliveryRate'
        : exp.winningMetric === 'TRACKED_OPEN_RATE'
          ? 'trackedOpenRate'
          : 'uniqueClickRate';

    return this.prisma.campaignExperiment.update({
      where: { id: exp.id },
      data: {
        winningVariantId: targetVariant.id,
        winnerSelectionMethod: 'MANUAL',
        winnerMetricValue: targetVariant[metricKey],
        winnerSelectedAt: new Date(),
        winnerSelectedByUserId: userId,
        winnerNotes: dto.notes || 'Manually selected by authorized user.',
        status: 'COMPLETED',
        completedAt: exp.completedAt || new Date(),
        version: { increment: 1 },
      },
      select: EXPERIMENT_SELECT,
    });
  }

  async getCampaignOptimizations(organizationId, campaignId) {
    const analytics = await this.analytics.getCampaignAnalytics(organizationId, campaignId);
    const experiments = await this.listExperiments(organizationId, campaignId);

    let variantResults = [];
    if (experiments.length > 0) {
      const latestResults = await this.getExperimentResults(organizationId, experiments[0].id);
      variantResults = latestResults.variants || [];
    }

    return buildCampaignOptimizations({
      analyticsSummary: analytics.summary,
      variantResults,
    });
  }
}
