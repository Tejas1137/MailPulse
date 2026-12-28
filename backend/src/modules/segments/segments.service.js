import {
  Dependencies,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import {
  buildCampaignEligibilitySql,
  buildSegmentWhereSql,
} from './segment-query-builder.util';
import {
  CATCH_ALL_WARNING_MESSAGE,
  OPERATOR_LABELS,
  OPERATORS_BY_DATA_TYPE,
  STANDARD_SEGMENT_FIELDS,
} from './segments.constants';
import { validateAndResolveFilterConfig } from './segments.schemas';

const SEGMENT_PUBLIC_SELECT = Object.freeze({
  id: true,
  organizationId: true,
  createdByUserId: true,
  updatedByUserId: true,
  name: true,
  description: true,
  matchType: true,
  filterConfig: true,
  cachedCount: true,
  cachedEligibleCount: true,
  cachedCatchAllCount: true,
  countUpdatedAt: true,
  createdAt: true,
  updatedAt: true,
});

const CONTACT_PREVIEW_SELECT = Object.freeze({
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  company: true,
  jobTitle: true,
  country: true,
  state: true,
  city: true,
  status: true,
  consentStatus: true,
  verificationStatus: true,
  verificationSubStatus: true,
  verifiedAt: true,
  customFields: true,
  createdAt: true,
  updatedAt: true,
  listMemberships: {
    where: { contactList: { deletedAt: null } },
    select: {
      contactList: { select: { id: true, name: true } },
    },
  },
  tagAssignments: {
    select: {
      tag: { select: { id: true, name: true, color: true } },
    },
  },
});

function formatSegmentContact(row) {
  const { listMemberships, tagAssignments, ...base } = row;
  return {
    ...base,
    lists: Array.isArray(listMemberships) ? listMemberships.map((m) => m.contactList) : [],
    tags: Array.isArray(tagAssignments) ? tagAssignments.map((a) => a.tag) : [],
  };
}

@Injectable()
@Dependencies(PrismaService)
export class SegmentsService {
  constructor(prismaService) {
    this.prisma = prismaService;
  }

  async _getOrgCustomFieldDefs(organizationId) {
    return this.prisma.customFieldDefinition.findMany({
      where: { organizationId },
      select: {
        id: true,
        name: true,
        key: true,
        fieldType: true,
        options: true,
      },
      orderBy: [{ name: 'asc' }],
    });
  }

  async getFieldMetadata(organizationId) {
    const [customFields, lists, tags] = await Promise.all([
      this._getOrgCustomFieldDefs(organizationId),
      this.prisma.contactList.findMany({
        where: { organizationId, deletedAt: null },
        select: { id: true, name: true },
        orderBy: [{ name: 'asc' }],
      }),
      this.prisma.tag.findMany({
        where: { organizationId },
        select: { id: true, name: true, color: true },
        orderBy: [{ name: 'asc' }],
      }),
    ]);

    const standard = STANDARD_SEGMENT_FIELDS.map((field) => ({
      key: field.key,
      label: field.label,
      category: field.category,
      dataType: field.dataType,
      operators: (OPERATORS_BY_DATA_TYPE[field.dataType] || []).map((op) => ({
        value: op,
        label: OPERATOR_LABELS[op] || op,
      })),
      options:
        field.dataType === 'LIST'
          ? lists.map((l) => ({ value: l.id, label: l.name }))
          : field.dataType === 'TAG'
            ? tags.map((t) => ({ value: t.id, label: t.name, color: t.color }))
            : field.options
              ? field.options.map((opt) => ({ value: opt, label: opt }))
              : null,
    }));

    const custom = customFields.map((def) => {
      const dataType = def.fieldType === 'TEXT' ? 'STRING' : def.fieldType;
      return {
        key: `cf:${def.key}`,
        customFieldKey: def.key,
        label: def.name,
        category: 'Custom Fields',
        dataType,
        operators: (OPERATORS_BY_DATA_TYPE[dataType] || []).map((op) => ({
          value: op,
          label: OPERATOR_LABELS[op] || op,
        })),
        options: Array.isArray(def.options)
          ? def.options.map((opt) => ({ value: opt, label: opt }))
          : null,
      };
    });

    return {
      fields: [...standard, ...custom],
      engagementAvailable: false,
      engagementNotice:
        'Engagement filters (email opened, clicked, campaign activity) are unavailable until campaign activity tracking is enabled.',
    };
  }

  /**
   * Computes exact segment audience totals + campaign-eligible breakdown inside MySQL.
   * Never loads all contacts into application memory.
   */
  async computeSegmentCounts(
    organizationId,
    resolvedFilter,
    { search = '', includeCatchAll = true } = {},
  ) {
    const whereSql = buildSegmentWhereSql(organizationId, resolvedFilter, { search });
    const eligibleSql = buildCampaignEligibilitySql(organizationId, { includeCatchAll });
    const eligibleValidSql = buildCampaignEligibilitySql(organizationId, { includeCatchAll: false });

    const rows = await this.prisma.$queryRaw(Prisma.sql`
      SELECT
        COUNT(*) AS totalCount,
        COALESCE(SUM(CASE WHEN ${eligibleSql} THEN 1 ELSE 0 END), 0) AS eligibleCount,
        COALESCE(SUM(CASE WHEN ${eligibleValidSql} THEN 1 ELSE 0 END), 0) AS eligibleValidCount,
        COALESCE(SUM(CASE WHEN ${eligibleSql} AND c.verification_status = 'CATCH_ALL' THEN 1 ELSE 0 END), 0) AS eligibleCatchAllCount
      FROM contacts c
      WHERE ${whereSql}
    `);

    const agg = rows?.[0] || {};
    const totalCount = Number(agg.totalCount || 0);
    const eligibleCount = Number(agg.eligibleCount || 0);
    const eligibleValidCount = Number(agg.eligibleValidCount || 0);
    const eligibleCatchAllCount = Number(agg.eligibleCatchAllCount || 0);

    return {
      totalCount,
      eligibleCount,
      eligibleValidCount,
      eligibleCatchAllCount,
      excludedCount: Math.max(0, totalCount - eligibleCount),
      warnings:
        eligibleCatchAllCount > 0
          ? [
              {
                code: 'CATCH_ALL_INCLUDED',
                count: eligibleCatchAllCount,
                message: `${eligibleCatchAllCount} campaign-eligible contact(s) use catch-all domains. ${CATCH_ALL_WARNING_MESSAGE}`,
              },
            ]
          : [],
    };
  }

  async _fetchMatchingContactsPage(
    organizationId,
    resolvedFilter,
    { page = 1, limit = 20, search = '', eligibleOnly = false, includeCatchAll = true } = {},
  ) {
    const skip = (page - 1) * limit;
    const counts = await this.computeSegmentCounts(organizationId, resolvedFilter, {
      search,
      includeCatchAll,
    });

    const filteredTotal = eligibleOnly ? counts.eligibleCount : counts.totalCount;
    if (filteredTotal === 0) {
      return {
        items: [],
        counts,
        pagination: {
          page,
          limit,
          total: 0,
          totalPages: 0,
        },
      };
    }

    const whereSql = buildSegmentWhereSql(organizationId, resolvedFilter, {
      search,
      eligibleOnly,
      includeCatchAll,
    });

    const idRows = await this.prisma.$queryRaw(Prisma.sql`
      SELECT c.id
      FROM contacts c
      WHERE ${whereSql}
      ORDER BY c.created_at DESC, c.id ASC
      LIMIT ${limit} OFFSET ${skip}
    `);

    const ids = (idRows || []).map((r) => r.id).filter(Boolean);
    if (ids.length === 0) {
      return {
        items: [],
        counts,
        pagination: {
          page,
          limit,
          total: filteredTotal,
          totalPages: Math.ceil(filteredTotal / limit),
        },
      };
    }

    const contacts = await this.prisma.contact.findMany({
      where: {
        organizationId,
        deletedAt: null,
        id: { in: ids },
      },
      select: CONTACT_PREVIEW_SELECT,
    });

    // Preserve exact SQL pagination order.
    const byId = new Map(contacts.map((c) => [c.id, formatSegmentContact(c)]));
    const ordered = ids.map((id) => byId.get(id)).filter(Boolean);

    return {
      items: ordered,
      counts,
      pagination: {
        page,
        limit,
        total: filteredTotal,
        totalPages: Math.ceil(filteredTotal / limit),
      },
    };
  }

  async _syncCachedCounts(segmentId, organizationId, counts) {
    return this.prisma.segment.updateMany({
      where: { id: segmentId, organizationId, deletedAt: null },
      data: {
        cachedCount: counts.totalCount,
        cachedEligibleCount: counts.eligibleCount,
        cachedCatchAllCount: counts.eligibleCatchAllCount,
        countUpdatedAt: new Date(),
      },
    });
  }

  async listSegments(organizationId, query = {}) {
    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const where = {
      organizationId,
      deletedAt: null,
    };

    if (query.matchType) {
      where.matchType = query.matchType;
    }

    if (query.search) {
      const term = query.search.trim();
      where.OR = [
        { name: { contains: term } },
        { description: { contains: term } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.segment.findMany({
        where,
        select: SEGMENT_PUBLIC_SELECT,
        orderBy: [{ updatedAt: 'desc' }],
        skip,
        take: limit,
      }),
      this.prisma.segment.count({ where }),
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

  async _requireSegment(organizationId, segmentId) {
    const segment = await this.prisma.segment.findFirst({
      where: {
        id: segmentId,
        organizationId,
        deletedAt: null,
      },
      select: SEGMENT_PUBLIC_SELECT,
    });
    if (!segment) {
      throw new NotFoundException('Segment not found.');
    }
    return segment;
  }

  async getSegmentById(organizationId, segmentId) {
    return this._requireSegment(organizationId, segmentId);
  }

  async createSegment(currentUser, dto) {
    const customFieldDefs = await this._getOrgCustomFieldDefs(currentUser.organizationId);
    const { canonicalConfig, resolved } = validateAndResolveFilterConfig(
      dto.filterConfig,
      customFieldDefs,
    );

    const effectiveMatchType = dto.matchType || canonicalConfig.matchType;
    canonicalConfig.matchType = effectiveMatchType;
    resolved.matchType = effectiveMatchType;

    const counts = await this.computeSegmentCounts(currentUser.organizationId, resolved);

    const created = await this.prisma.segment.create({
      data: {
        organizationId: currentUser.organizationId,
        createdByUserId: currentUser.userId,
        updatedByUserId: currentUser.userId,
        name: dto.name,
        description: dto.description ?? null,
        matchType: effectiveMatchType,
        filterConfig: canonicalConfig,
        cachedCount: counts.totalCount,
        cachedEligibleCount: counts.eligibleCount,
        cachedCatchAllCount: counts.eligibleCatchAllCount,
        countUpdatedAt: new Date(),
      },
      select: SEGMENT_PUBLIC_SELECT,
    });

    return {
      ...created,
      counts,
    };
  }

  async updateSegment(currentUser, segmentId, dto) {
    const existing = await this._requireSegment(currentUser.organizationId, segmentId);
    const data = {
      updatedByUserId: currentUser.userId,
    };

    if (dto.name !== undefined) data.name = dto.name;
    if (dto.description !== undefined) data.description = dto.description;

    let counts = null;
    if (dto.filterConfig !== undefined || dto.matchType !== undefined) {
      const customFieldDefs = await this._getOrgCustomFieldDefs(currentUser.organizationId);
      const sourceConfig = dto.filterConfig ?? existing.filterConfig;
      const { canonicalConfig, resolved } = validateAndResolveFilterConfig(
        sourceConfig,
        customFieldDefs,
      );
      const effectiveMatchType =
        dto.matchType || dto.filterConfig?.matchType || canonicalConfig.matchType;
      canonicalConfig.matchType = effectiveMatchType;
      resolved.matchType = effectiveMatchType;

      counts = await this.computeSegmentCounts(currentUser.organizationId, resolved);
      data.matchType = effectiveMatchType;
      data.filterConfig = canonicalConfig;
      data.cachedCount = counts.totalCount;
      data.cachedEligibleCount = counts.eligibleCount;
      data.cachedCatchAllCount = counts.eligibleCatchAllCount;
      data.countUpdatedAt = new Date();
    }

    const updated = await this.prisma.segment.update({
      where: { id: existing.id },
      data,
      select: SEGMENT_PUBLIC_SELECT,
    });

    return counts ? { ...updated, counts } : updated;
  }

  async duplicateSegment(currentUser, segmentId) {
    const existing = await this._requireSegment(currentUser.organizationId, segmentId);
    const copyName = `${existing.name} (Copy)`.slice(0, 150);

    const customFieldDefs = await this._getOrgCustomFieldDefs(currentUser.organizationId);
    const { canonicalConfig, resolved } = validateAndResolveFilterConfig(
      existing.filterConfig,
      customFieldDefs,
    );
    const counts = await this.computeSegmentCounts(currentUser.organizationId, resolved);

    const created = await this.prisma.segment.create({
      data: {
        organizationId: currentUser.organizationId,
        createdByUserId: currentUser.userId,
        updatedByUserId: currentUser.userId,
        name: copyName,
        description: existing.description,
        matchType: existing.matchType,
        filterConfig: canonicalConfig,
        cachedCount: counts.totalCount,
        cachedEligibleCount: counts.eligibleCount,
        cachedCatchAllCount: counts.eligibleCatchAllCount,
        countUpdatedAt: new Date(),
      },
      select: SEGMENT_PUBLIC_SELECT,
    });

    return { ...created, counts };
  }

  async deleteSegment(organizationId, segmentId) {
    const existing = await this._requireSegment(organizationId, segmentId);
    await this.prisma.segment.update({
      where: { id: existing.id },
      data: { deletedAt: new Date() },
    });
    return { id: existing.id, deleted: true };
  }

  async previewSegment(organizationId, dto) {
    const customFieldDefs = await this._getOrgCustomFieldDefs(organizationId);
    const { resolved } = validateAndResolveFilterConfig(dto.filterConfig, customFieldDefs);

    return this._fetchMatchingContactsPage(organizationId, resolved, {
      page: dto.page || 1,
      limit: dto.limit || 20,
      search: dto.search || '',
      eligibleOnly: Boolean(dto.eligibleOnly),
      includeCatchAll: dto.includeCatchAll !== false,
    });
  }

  async getSegmentCount(organizationId, segmentId) {
    const segment = await this._requireSegment(organizationId, segmentId);
    const customFieldDefs = await this._getOrgCustomFieldDefs(organizationId);
    const { resolved } = validateAndResolveFilterConfig(segment.filterConfig, customFieldDefs);

    const counts = await this.computeSegmentCounts(organizationId, resolved);
    await this._syncCachedCounts(segment.id, organizationId, counts);

    return {
      segmentId: segment.id,
      ...counts,
      countUpdatedAt: new Date().toISOString(),
    };
  }

  async getSegmentContacts(organizationId, segmentId, query = {}) {
    const segment = await this._requireSegment(organizationId, segmentId);
    const customFieldDefs = await this._getOrgCustomFieldDefs(organizationId);
    const { resolved } = validateAndResolveFilterConfig(segment.filterConfig, customFieldDefs);

    const pageData = await this._fetchMatchingContactsPage(organizationId, resolved, {
      page: query.page || 1,
      limit: query.limit || 20,
      search: query.search || '',
      eligibleOnly: Boolean(query.eligibleOnly),
      includeCatchAll: query.includeCatchAll !== false,
    });

    if (!query.search) {
      await this._syncCachedCounts(segment.id, organizationId, pageData.counts);
    }

    return {
      segment: {
        id: segment.id,
        name: segment.name,
        matchType: segment.matchType,
      },
      ...pageData,
    };
  }

  /**
   * Reusable helper for future Campaigns module (Phase 10).
   * Always enforces mandatory email verification + consent + suppression rules.
   */
  async buildCampaignEligibleWhereSql(organizationId, segmentId, { includeCatchAll = true } = {}) {
    const segment = await this._requireSegment(organizationId, segmentId);
    const customFieldDefs = await this._getOrgCustomFieldDefs(organizationId);
    const { resolved } = validateAndResolveFilterConfig(segment.filterConfig, customFieldDefs);
    return {
      segment,
      whereSql: buildSegmentWhereSql(organizationId, resolved, {
        eligibleOnly: true,
        includeCatchAll,
      }),
    };
  }
}
