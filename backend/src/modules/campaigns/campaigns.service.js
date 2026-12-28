import {
  BadRequestException,
  ConflictException,
  Dependencies,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { validateAndResolveFilterConfig } from '../segments/segments.schemas';
import { buildSegmentWhereSql } from '../segments/segment-query-builder.util';
import { SegmentsService } from '../segments/segments.service';
import {
  EDITABLE_CAMPAIGN_STATUSES,
  LOCKED_SENDING_STATUSES,
  SAFE_POST_SEND_FIELDS,
} from './campaigns.constants';
import {
  buildBucketFilterSql,
  buildCampaignBaseWhereSql,
  buildRecipientBucketCaseSql,
  formatRecipientSummaryRow,
} from './campaign-eligibility.util';

const CAMPAIGN_LIST_SELECT = Object.freeze({
  id: true,
  organizationId: true,
  createdByUserId: true,
  updatedByUserId: true,
  name: true,
  subject: true,
  previewText: true,
  fromName: true,
  fromEmail: true,
  replyToEmail: true,
  campaignType: true,
  status: true,
  recipientSource: true,
  recipientConfig: true,
  templateId: true,
  version: true,
  scheduledAt: true,
  startedAt: true,
  completedAt: true,
  cancelledAt: true,
  lastValidatedAt: true,
  recipientCount: true,
  eligibleCount: true,
  excludedCount: true,
  validCount: true,
  catchAllCount: true,
  sentCount: true,
  deliveredCount: true,
  bouncedCount: true,
  complainedCount: true,
  failedCount: true,
  createdAt: true,
  updatedAt: true,
  template: {
    select: {
      id: true,
      name: true,
      subject: true,
      previewText: true,
      status: true,
      updatedAt: true,
    },
  },
});

const CAMPAIGN_DETAIL_SELECT = Object.freeze({
  ...CAMPAIGN_LIST_SELECT,
  template: {
    select: {
      id: true,
      name: true,
      subject: true,
      previewText: true,
      status: true,
      compiledHtml: true,
      plainText: true,
      updatedAt: true,
      deletedAt: true,
    },
  },
});

const DEFAULT_RECIPIENT_CONFIG = Object.freeze({
  listId: null,
  segmentId: null,
  includeCatchAll: true,
});

function normalizeRecipientConfig(source, rawConfig) {
  const cfg = rawConfig && typeof rawConfig === 'object' ? rawConfig : {};
  const includeCatchAll =
    typeof cfg.includeCatchAll === 'boolean' ? cfg.includeCatchAll : true;
  if (source === 'CONTACT_LIST') {
    return {
      listId: cfg.listId || null,
      segmentId: null,
      includeCatchAll,
    };
  }
  if (source === 'SEGMENT') {
    return {
      listId: null,
      segmentId: cfg.segmentId || null,
      includeCatchAll,
    };
  }
  return {
    listId: null,
    segmentId: null,
    includeCatchAll,
  };
}

@Injectable()
@Dependencies(PrismaService, SegmentsService)
export class CampaignsService {
  constructor(prismaService, segmentsService) {
    this.prisma = prismaService;
    this.segmentsService = segmentsService;
  }

  async _requireCampaign(organizationId, campaignId, select = CAMPAIGN_DETAIL_SELECT) {
    const campaign = await this.prisma.campaign.findFirst({
      where: {
        id: campaignId,
        organizationId,
        deletedAt: null,
      },
      select,
    });
    if (!campaign) {
      throw new NotFoundException('Campaign not found.');
    }
    return campaign;
  }

  async _validateRecipientSourceOwnership(organizationId, recipientSource, recipientConfig) {
    const normalized = normalizeRecipientConfig(recipientSource, recipientConfig);

    if (recipientSource === 'CONTACT_LIST') {
      if (!normalized.listId) {
        return { normalized, list: null, segment: null, segmentWhereSql: null };
      }
      const list = await this.prisma.contactList.findFirst({
        where: {
          id: normalized.listId,
          organizationId,
          deletedAt: null,
        },
        select: { id: true, name: true },
      });
      if (!list) {
        throw new NotFoundException('Selected contact list not found.');
      }
      return { normalized, list, segment: null, segmentWhereSql: null };
    }

    if (recipientSource === 'SEGMENT') {
      if (!normalized.segmentId) {
        return { normalized, list: null, segment: null, segmentWhereSql: null };
      }
      const segment = await this.segmentsService.getSegmentById(
        organizationId,
        normalized.segmentId,
      );
      const customFieldDefs = await this.prisma.customFieldDefinition.findMany({
        where: { organizationId },
        select: { id: true, name: true, key: true, fieldType: true, options: true },
      });
      const { resolved } = validateAndResolveFilterConfig(
        segment.filterConfig,
        customFieldDefs,
      );
      const segmentWhereSql = buildSegmentWhereSql(organizationId, resolved);
      return { normalized, list: null, segment, segmentWhereSql };
    }

    return { normalized, list: null, segment: null, segmentWhereSql: null };
  }

  async _validateTemplateOwnership(organizationId, templateId, { requireUsable = false } = {}) {
    if (!templateId) {
      if (requireUsable) {
        return { template: null, error: 'Select an email template before marking the campaign ready.' };
      }
      return { template: null, error: null };
    }

    const template = await this.prisma.emailTemplate.findFirst({
      where: {
        id: templateId,
        organizationId,
        deletedAt: null,
      },
      select: {
        id: true,
        name: true,
        subject: true,
        previewText: true,
        status: true,
        compiledHtml: true,
        updatedAt: true,
      },
    });

    if (!template) {
      if (requireUsable) {
        return { template: null, error: 'Selected email template was not found or has been deleted.' };
      }
      throw new NotFoundException('Selected email template not found.');
    }

    if (requireUsable) {
      if (template.status === 'ARCHIVED') {
        return { template, error: 'Archived templates cannot be used for a ready campaign.' };
      }
      if (!template.compiledHtml || template.compiledHtml.trim().length === 0) {
        return { template, error: 'Selected template has no compiled HTML content yet.' };
      }
    }

    return { template, error: null };
  }

  /**
   * Database-side recipient summary & optional paginated recipient rows.
   * Zero double-counting and O(pageSize) memory.
   */
  async _computeRecipientBreakdown({
    organizationId,
    recipientSource,
    recipientConfig,
    page = 1,
    limit = 15,
    search = '',
    bucket = 'ALL',
    includeItems = false,
  }) {
    const { normalized, list, segment, segmentWhereSql } =
      await this._validateRecipientSourceOwnership(
        organizationId,
        recipientSource,
        recipientConfig || DEFAULT_RECIPIENT_CONFIG,
      );

    // If list/segment source selected without an ID yet, return clean zero summary.
    if (
      (recipientSource === 'CONTACT_LIST' && !normalized.listId) ||
      (recipientSource === 'SEGMENT' && !normalized.segmentId)
    ) {
      const emptySummary = formatRecipientSummaryRow({}, normalized.includeCatchAll);
      return {
        source: { recipientSource, recipientConfig: normalized, list, segment: segment ? { id: segment.id, name: segment.name } : null },
        summary: emptySummary,
        items: [],
        pagination: { page, limit, total: 0, totalPages: 0 },
      };
    }

    const baseWhereSql = buildCampaignBaseWhereSql({
      organizationId,
      recipientSource,
      listId: normalized.listId,
      segmentWhereSql,
      search,
    });
    const bucketCaseSql = buildRecipientBucketCaseSql(normalized.includeCatchAll);

    const aggRows = await this.prisma.$queryRaw(Prisma.sql`
      SELECT
        COUNT(*) AS totalMatching,
        COALESCE(SUM(CASE WHEN (${bucketCaseSql}) = 'ELIGIBLE_VALID' THEN 1 ELSE 0 END), 0) AS validCount,
        COALESCE(SUM(CASE WHEN (${bucketCaseSql}) = 'ELIGIBLE_CATCH_ALL' THEN 1 ELSE 0 END), 0) AS eligibleCatchAllCount,
        COALESCE(SUM(CASE WHEN (${bucketCaseSql}) = 'CATCH_ALL_EXCLUDED' THEN 1 ELSE 0 END), 0) AS catchAllExcludedCount,
        COALESCE(SUM(CASE WHEN (${bucketCaseSql}) = 'INVALID_VERIFICATION' THEN 1 ELSE 0 END), 0) AS invalidCount,
        COALESCE(SUM(CASE WHEN (${bucketCaseSql}) = 'UNKNOWN_VERIFICATION' THEN 1 ELSE 0 END), 0) AS unknownCount,
        COALESCE(SUM(CASE WHEN (${bucketCaseSql}) = 'RISKY_VERIFICATION' THEN 1 ELSE 0 END), 0) AS riskyCount,
        COALESCE(SUM(CASE WHEN (${bucketCaseSql}) = 'MISSING_OR_EXPIRED_VERIFICATION' THEN 1 ELSE 0 END), 0) AS missingOrExpiredCount,
        COALESCE(SUM(CASE WHEN (${bucketCaseSql}) = 'NO_CONSENT' THEN 1 ELSE 0 END), 0) AS noConsentCount,
        COALESCE(SUM(CASE WHEN (${bucketCaseSql}) = 'UNSUBSCRIBED' THEN 1 ELSE 0 END), 0) AS unsubscribedCount,
        COALESCE(SUM(CASE WHEN (${bucketCaseSql}) = 'BOUNCED' THEN 1 ELSE 0 END), 0) AS bouncedCount,
        COALESCE(SUM(CASE WHEN (${bucketCaseSql}) = 'COMPLAINED' THEN 1 ELSE 0 END), 0) AS complainedCount,
        COALESCE(SUM(CASE WHEN (${bucketCaseSql}) = 'SUPPRESSED' THEN 1 ELSE 0 END), 0) AS suppressedCount
      FROM contacts c
      LEFT JOIN email_verifications ev
        ON ev.organization_id = ${organizationId}
        AND ev.normalized_email = LOWER(TRIM(c.email))
      WHERE ${baseWhereSql}
    `);

    const summary = formatRecipientSummaryRow(aggRows?.[0] || {}, normalized.includeCatchAll);

    if (!includeItems) {
      return {
        source: {
          recipientSource,
          recipientConfig: normalized,
          list,
          segment: segment ? { id: segment.id, name: segment.name } : null,
        },
        summary,
        items: [],
        pagination: { page, limit, total: summary.totalMatching, totalPages: 0 },
      };
    }

    const bucketFilterSql = buildBucketFilterSql(bucket, normalized.includeCatchAll);
    const itemsWhereSql = bucketFilterSql
      ? Prisma.sql`${baseWhereSql} AND ${bucketFilterSql}`
      : baseWhereSql;

    const bucketTotal =
      bucket === 'ELIGIBLE'
        ? summary.eligibleCount
        : bucket === 'VALID'
          ? summary.validCount
          : bucket === 'CATCH_ALL'
            ? summary.catchAllCount
            : bucket === 'EXCLUDED'
              ? summary.excludedCount
              : summary.totalMatching;

    if (bucketTotal === 0) {
      return {
        source: {
          recipientSource,
          recipientConfig: normalized,
          list,
          segment: segment ? { id: segment.id, name: segment.name } : null,
        },
        summary,
        items: [],
        pagination: { page, limit, total: 0, totalPages: 0 },
      };
    }

    const skip = (page - 1) * limit;
    const rows = await this.prisma.$queryRaw(Prisma.sql`
      SELECT
        c.id,
        c.email,
        c.first_name AS firstName,
        c.last_name AS lastName,
        c.company,
        c.status,
        c.consent_status AS consentStatus,
        ev.status AS verificationStatus,
        ev.sub_status AS verificationSubStatus,
        ev.expires_at AS verificationExpiresAt,
        (${bucketCaseSql}) AS eligibilityBucket
      FROM contacts c
      LEFT JOIN email_verifications ev
        ON ev.organization_id = ${organizationId}
        AND ev.normalized_email = LOWER(TRIM(c.email))
      WHERE ${itemsWhereSql}
      ORDER BY c.created_at DESC, c.id ASC
      LIMIT ${limit} OFFSET ${skip}
    `);

    const items = (rows || []).map((r) => ({
      id: r.id,
      email: r.email,
      firstName: r.firstName,
      lastName: r.lastName,
      company: r.company,
      status: r.status,
      consentStatus: r.consentStatus,
      verificationStatus: r.verificationStatus || null,
      verificationSubStatus: r.verificationSubStatus || null,
      verificationExpiresAt: r.verificationExpiresAt || null,
      eligibilityBucket: r.eligibilityBucket,
      eligible:
        r.eligibilityBucket === 'ELIGIBLE_VALID' ||
        r.eligibilityBucket === 'ELIGIBLE_CATCH_ALL',
    }));

    return {
      source: {
        recipientSource,
        recipientConfig: normalized,
        list,
        segment: segment ? { id: segment.id, name: segment.name } : null,
      },
      summary,
      items,
      pagination: {
        page,
        limit,
        total: bucketTotal,
        totalPages: Math.ceil(bucketTotal / limit),
      },
    };
  }

  async listCampaigns(organizationId, query = {}) {
    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const where = {
      organizationId,
      deletedAt: null,
    };

    if (query.status) where.status = query.status;
    if (query.campaignType) where.campaignType = query.campaignType;
    if (query.search) {
      const term = query.search.trim();
      where.OR = [
        { name: { contains: term } },
        { subject: { contains: term } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.campaign.findMany({
        where,
        select: CAMPAIGN_LIST_SELECT,
        orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
        skip,
        take: limit,
      }),
      this.prisma.campaign.count({ where }),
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

  async getCampaignById(organizationId, campaignId) {
    const campaign = await this._requireCampaign(organizationId, campaignId, CAMPAIGN_DETAIL_SELECT);
    if (campaign.template && campaign.template.deletedAt) {
      campaign.template = null;
    }
    return campaign;
  }

  async createCampaign(currentUser, dto) {
    const { organizationId, userId } = currentUser;

    // Idempotency protection: avoid duplicate campaign creation on retried requests.
    if (dto.idempotencyKey) {
      const existing = await this.prisma.campaign.findFirst({
        where: {
          organizationId,
          idempotencyKey: dto.idempotencyKey,
          deletedAt: null,
        },
        select: CAMPAIGN_DETAIL_SELECT,
      });
      if (existing) {
        return existing;
      }
    }

    const recipientSource = dto.recipientSource || 'ALL_CONTACTS';
    const { normalized } = await this._validateRecipientSourceOwnership(
      organizationId,
      recipientSource,
      dto.recipientConfig || DEFAULT_RECIPIENT_CONFIG,
    );

    if (dto.templateId) {
      await this._validateTemplateOwnership(organizationId, dto.templateId, {
        requireUsable: false,
      });
    }

    const breakdown = await this._computeRecipientBreakdown({
      organizationId,
      recipientSource,
      recipientConfig: normalized,
      includeItems: false,
    });

    const created = await this.prisma.campaign.create({
      data: {
        organizationId,
        createdByUserId: userId,
        updatedByUserId: userId,
        name: dto.name,
        subject: dto.subject ?? null,
        previewText: dto.previewText ?? null,
        fromName: dto.fromName ?? null,
        fromEmail: dto.fromEmail ?? null,
        replyToEmail: dto.replyToEmail ?? null,
        campaignType: dto.campaignType || 'REGULAR',
        status: 'DRAFT',
        recipientSource,
        recipientConfig: normalized,
        templateId: dto.templateId ?? null,
        idempotencyKey: dto.idempotencyKey ?? null,
        recipientCount: breakdown.summary.totalMatching,
        eligibleCount: breakdown.summary.eligibleCount,
        excludedCount: breakdown.summary.excludedCount,
        validCount: breakdown.summary.validCount,
        catchAllCount: breakdown.summary.catchAllCount,
      },
      select: CAMPAIGN_DETAIL_SELECT,
    });

    return created;
  }

  async updateCampaign(currentUser, campaignId, dto) {
    const { organizationId, userId } = currentUser;
    const existing = await this._requireCampaign(organizationId, campaignId, CAMPAIGN_LIST_SELECT);

    // Protect campaigns once sending/scheduling has begun.
    if (LOCKED_SENDING_STATUSES.has(existing.status)) {
      const attemptedFields = Object.keys(dto).filter((k) => dto[k] !== undefined);
      const disallowed = attemptedFields.filter((f) => !SAFE_POST_SEND_FIELDS.has(f));
      if (disallowed.length > 0) {
        throw new BadRequestException({
          code: 'CAMPAIGN_LOCKED',
          message: `Campaign in status ${existing.status} cannot modify: ${disallowed.join(', ')}.`,
        });
      }
    }

    if (
      dto.expectedVersion !== undefined &&
      existing.version !== dto.expectedVersion
    ) {
      throw new ConflictException({
        code: 'VERSION_CONFLICT',
        message: 'This campaign was updated elsewhere. Reload the latest version before saving.',
      });
    }

    const data = {
      updatedByUserId: userId,
      version: { increment: 1 },
    };

    for (const field of ['name', 'subject', 'previewText', 'fromName', 'fromEmail', 'replyToEmail', 'campaignType']) {
      if (dto[field] !== undefined) data[field] = dto[field];
    }

    if (dto.templateId !== undefined) {
      if (dto.templateId !== null) {
        await this._validateTemplateOwnership(organizationId, dto.templateId, {
          requireUsable: false,
        });
      }
      data.templateId = dto.templateId;
    }

    const nextSource = dto.recipientSource ?? existing.recipientSource;
    const nextConfigInput =
      dto.recipientConfig !== undefined ? dto.recipientConfig : existing.recipientConfig;

    let recipientSourceChanged =
      dto.recipientSource !== undefined || dto.recipientConfig !== undefined;

    if (recipientSourceChanged) {
      const { normalized } = await this._validateRecipientSourceOwnership(
        organizationId,
        nextSource,
        nextConfigInput || DEFAULT_RECIPIENT_CONFIG,
      );
      const breakdown = await this._computeRecipientBreakdown({
        organizationId,
        recipientSource: nextSource,
        recipientConfig: normalized,
        includeItems: false,
      });
      data.recipientSource = nextSource;
      data.recipientConfig = normalized;
      data.recipientCount = breakdown.summary.totalMatching;
      data.eligibleCount = breakdown.summary.eligibleCount;
      data.excludedCount = breakdown.summary.excludedCount;
      data.validCount = breakdown.summary.validCount;
      data.catchAllCount = breakdown.summary.catchAllCount;
    }

    // Any structural edit on a READY campaign returns it to DRAFT until re-validated.
    if (existing.status === 'READY' && EDITABLE_CAMPAIGN_STATUSES.has(existing.status)) {
      const structuralKeys = [
        'subject',
        'fromName',
        'fromEmail',
        'templateId',
        'recipientSource',
        'recipientConfig',
      ];
      if (structuralKeys.some((k) => dto[k] !== undefined) || dto.status === 'DRAFT') {
        data.status = 'DRAFT';
      }
    } else if (dto.status === 'DRAFT' && EDITABLE_CAMPAIGN_STATUSES.has(existing.status)) {
      data.status = 'DRAFT';
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.campaign.updateMany({
        where: {
          id: existing.id,
          organizationId,
          deletedAt: null,
          version: dto.expectedVersion ?? existing.version,
        },
        data,
      });

      if (updated.count === 0) {
        throw new ConflictException({
          code: 'VERSION_CONFLICT',
          message: 'Campaign was modified concurrently. Please reload and try again.',
        });
      }

      return tx.campaign.findFirst({
        where: { id: existing.id, organizationId, deletedAt: null },
        select: CAMPAIGN_DETAIL_SELECT,
      });
    });
  }

  async duplicateCampaign(currentUser, campaignId) {
    const { organizationId, userId } = currentUser;
    const existing = await this._requireCampaign(organizationId, campaignId, CAMPAIGN_LIST_SELECT);
    const copyName = `${existing.name} (Copy)`.slice(0, 150);

    const breakdown = await this._computeRecipientBreakdown({
      organizationId,
      recipientSource: existing.recipientSource,
      recipientConfig: existing.recipientConfig || DEFAULT_RECIPIENT_CONFIG,
      includeItems: false,
    });

    return this.prisma.campaign.create({
      data: {
        organizationId,
        createdByUserId: userId,
        updatedByUserId: userId,
        name: copyName,
        subject: existing.subject,
        previewText: existing.previewText,
        fromName: existing.fromName,
        fromEmail: existing.fromEmail,
        replyToEmail: existing.replyToEmail,
        campaignType: existing.campaignType,
        status: 'DRAFT',
        recipientSource: existing.recipientSource,
        recipientConfig: existing.recipientConfig || DEFAULT_RECIPIENT_CONFIG,
        templateId: existing.templateId,
        recipientCount: breakdown.summary.totalMatching,
        eligibleCount: breakdown.summary.eligibleCount,
        excludedCount: breakdown.summary.excludedCount,
        validCount: breakdown.summary.validCount,
        catchAllCount: breakdown.summary.catchAllCount,
      },
      select: CAMPAIGN_DETAIL_SELECT,
    });
  }

  async deleteCampaign(organizationId, campaignId) {
    const existing = await this._requireCampaign(organizationId, campaignId, CAMPAIGN_LIST_SELECT);
    if (existing.status === 'SENDING' || existing.status === 'QUEUED') {
      throw new BadRequestException('Cannot delete a campaign while it is queued or sending.');
    }
    await this.prisma.campaign.update({
      where: { id: existing.id },
      data: { deletedAt: new Date() },
    });
    return { id: existing.id, deleted: true };
  }

  async previewRecipients(organizationId, campaignId, dto = {}) {
    const campaign = await this._requireCampaign(organizationId, campaignId, CAMPAIGN_LIST_SELECT);
    const recipientSource = dto.recipientSource ?? campaign.recipientSource;
    const recipientConfig =
      dto.recipientConfig !== undefined
        ? dto.recipientConfig
        : (campaign.recipientConfig || DEFAULT_RECIPIENT_CONFIG);

    const preview = await this._computeRecipientBreakdown({
      organizationId,
      recipientSource,
      recipientConfig,
      page: dto.page || 1,
      limit: dto.limit || 15,
      search: dto.search || '',
      bucket: dto.bucket || 'ALL',
      includeItems: true,
    });

    return preview;
  }

  async getCampaignRecipients(organizationId, campaignId, query = {}) {
    const campaign = await this._requireCampaign(organizationId, campaignId, CAMPAIGN_LIST_SELECT);
    return this._computeRecipientBreakdown({
      organizationId,
      recipientSource: campaign.recipientSource,
      recipientConfig: campaign.recipientConfig || DEFAULT_RECIPIENT_CONFIG,
      page: query.page || 1,
      limit: query.limit || 20,
      search: query.search || '',
      bucket: query.bucket || 'ALL',
      includeItems: true,
    });
  }

  async validateCampaign(currentUser, campaignId, dto = {}) {
    const { organizationId, userId } = currentUser;
    const campaign = await this._requireCampaign(organizationId, campaignId, CAMPAIGN_DETAIL_SELECT);

    if (LOCKED_SENDING_STATUSES.has(campaign.status) && dto.markReady) {
      throw new BadRequestException(`Campaign in status ${campaign.status} cannot be transitioned to READY.`);
    }

    if (dto.expectedVersion !== undefined && campaign.version !== dto.expectedVersion) {
      throw new ConflictException({
        code: 'VERSION_CONFLICT',
        message: 'Campaign was updated elsewhere. Reload and validate again.',
      });
    }

    const errors = [];
    const warnings = [];

    if (!campaign.name || !campaign.name.trim()) {
      errors.push({ field: 'name', message: 'Campaign name is required.' });
    }
    if (!campaign.subject || !campaign.subject.trim()) {
      errors.push({ field: 'subject', message: 'Email subject is required before marking ready.' });
    }
    if (!campaign.fromName || !campaign.fromName.trim()) {
      errors.push({ field: 'fromName', message: 'Sender name is required before marking ready.' });
    }
    if (!campaign.fromEmail || !campaign.fromEmail.trim()) {
      errors.push({ field: 'fromEmail', message: 'Sender email address is required before marking ready.' });
    }

    const { error: templateError } = await this._validateTemplateOwnership(
      organizationId,
      campaign.templateId,
      { requireUsable: true },
    );
    if (templateError) {
      errors.push({ field: 'templateId', message: templateError });
    }

    const cfg = normalizeRecipientConfig(campaign.recipientSource, campaign.recipientConfig);
    if (campaign.recipientSource === 'CONTACT_LIST' && !cfg.listId) {
      errors.push({ field: 'recipientConfig.listId', message: 'Select a contact list.' });
    }
    if (campaign.recipientSource === 'SEGMENT' && !cfg.segmentId) {
      errors.push({ field: 'recipientConfig.segmentId', message: 'Select a saved audience segment.' });
    }

    let recipientSummary = formatRecipientSummaryRow({}, cfg.includeCatchAll);
    try {
      const breakdown = await this._computeRecipientBreakdown({
        organizationId,
        recipientSource: campaign.recipientSource,
        recipientConfig: cfg,
        includeItems: false,
      });
      recipientSummary = breakdown.summary;
      if (recipientSummary.warnings.length > 0) {
        warnings.push(...recipientSummary.warnings);
      }
      if (recipientSummary.eligibleCount === 0) {
        errors.push({
          field: 'recipients',
          message:
            'Campaign has 0 eligible recipients. Recipients must have BOTH fresh VALID or CATCH_ALL verification AND GRANTED marketing consent.',
        });
      }
    } catch (err) {
      errors.push({
        field: 'recipientSource',
        message: err?.message || 'Selected recipient source is invalid or unavailable.',
      });
    }

    const ready = errors.length === 0;
    const shouldMarkReady = Boolean(dto.markReady && ready && campaign.status === 'DRAFT');

    const updatedCampaign = await this.prisma.$transaction(async (tx) => {
      const updateResult = await tx.campaign.updateMany({
        where: {
          id: campaign.id,
          organizationId,
          deletedAt: null,
          version: dto.expectedVersion ?? campaign.version,
        },
        data: {
          updatedByUserId: userId,
          version: { increment: 1 },
          status: shouldMarkReady ? 'READY' : campaign.status,
          lastValidatedAt: new Date(),
          recipientCount: recipientSummary.totalMatching,
          eligibleCount: recipientSummary.eligibleCount,
          excludedCount: recipientSummary.excludedCount,
          validCount: recipientSummary.validCount,
          catchAllCount: recipientSummary.catchAllCount,
        },
      });
      if (updateResult.count === 0) {
        throw new ConflictException({
          code: 'VERSION_CONFLICT',
          message: 'Campaign was modified concurrently during validation.',
        });
      }
      return tx.campaign.findFirst({
        where: { id: campaign.id, organizationId, deletedAt: null },
        select: CAMPAIGN_DETAIL_SELECT,
      });
    });

    return {
      ready,
      errors,
      warnings,
      recipientSummary,
      campaign: updatedCampaign,
    };
  }

  /**
   * Phase 10B readiness contract (NO emails are sent in Phase 10A).
   * Always recalculates live server-side verification, consent, and suppression rules.
   */
  async resolveEligibleRecipientsForSend(organizationId, campaignId) {
    const campaign = await this._requireCampaign(organizationId, campaignId, CAMPAIGN_DETAIL_SELECT);
    const { template, error: templateError } = await this._validateTemplateOwnership(
      organizationId,
      campaign.templateId,
      { requireUsable: true },
    );
    if (templateError) {
      throw new BadRequestException(templateError);
    }

    const breakdown = await this._computeRecipientBreakdown({
      organizationId,
      recipientSource: campaign.recipientSource,
      recipientConfig: campaign.recipientConfig || DEFAULT_RECIPIENT_CONFIG,
      includeItems: false,
    });

    return {
      campaign,
      template,
      recipientSummary: breakdown.summary,
    };
  }
}
