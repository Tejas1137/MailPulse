'use strict';

const assert = require('assert');
const { BadRequestException, NotFoundException } = require('@nestjs/common');
const {
  validateAndResolveFilterConfig,
  createSegmentSchema,
  segmentFilterConfigSchema,
} = require('../dist/modules/segments/segments.schemas');
const {
  buildCampaignEligibilitySql,
  buildSegmentWhereSql,
  escapeLikePattern,
} = require('../dist/modules/segments/segment-query-builder.util');
const { SegmentsService } = require('../dist/modules/segments/segments.service');

const ORG_A = '11111111-1111-4111-8111-111111111111';
const ORG_B = '22222222-2222-4222-8222-222222222222';
const LIST_ID = '33333333-3333-4333-8333-333333333333';
const TAG_ID = '44444444-4444-4444-8444-444444444444';
const USER_ID = '55555555-5555-4555-8555-555555555555';

const CUSTOM_FIELD_DEFS = [
  { id: 'cf-1', name: 'Industry', key: 'industry', fieldType: 'TEXT', options: null },
  { id: 'cf-2', name: 'Annual Revenue', key: 'annual_revenue', fieldType: 'NUMBER', options: null },
  { id: 'cf-3', name: 'Signup Date', key: 'signup_date', fieldType: 'DATE', options: null },
  { id: 'cf-4', name: 'Is Enterprise', key: 'is_enterprise', fieldType: 'BOOLEAN', options: null },
  { id: 'cf-5', name: 'Plan Tier', key: 'plan_tier', fieldType: 'DROPDOWN', options: ['Free', 'Pro', 'Enterprise'] },
];

async function run() {
  // 1. escapeLikePattern escapes SQL wildcard chars
  assert.strictEqual(escapeLikePattern('100%_a\\b'), '100\\%\\_a\\\\b');

  // 2. Valid complex ALL + ANY filter config across standard + list + tag + custom fields
  const complexConfig = {
    matchType: 'ALL',
    groups: [
      {
        matchType: 'ALL',
        conditions: [
          { field: 'country', operator: 'is', value: 'India' },
          { field: 'state', operator: 'starts_with', value: 'Maha' },
          { field: 'city', operator: 'is_not_empty' },
          { field: 'company', operator: 'contains', value: 'Tech' },
          { field: 'verificationStatus', operator: 'is', value: 'VALID' },
          { field: 'consentStatus', operator: 'is', value: 'GRANTED' },
          { field: 'listId', operator: 'in_list', value: LIST_ID },
          { field: 'cf:industry', operator: 'contains', value: 'SaaS' },
          { field: 'cf:annual_revenue', operator: 'greater_than', value: 50000 },
          { field: 'cf:signup_date', operator: 'in_last_days', value: 30 },
          { field: 'cf:is_enterprise', operator: 'is', value: true },
          { field: 'cf:plan_tier', operator: 'is', value: 'Pro' },
        ],
      },
      {
        matchType: 'ANY',
        conditions: [
          { field: 'tagId', operator: 'has_tag', value: TAG_ID },
          { field: 'tagId', operator: 'does_not_have_tag', value: TAG_ID },
        ],
      },
    ],
  };
  const { canonicalConfig, resolved } = validateAndResolveFilterConfig(
    complexConfig,
    CUSTOM_FIELD_DEFS,
  );
  assert.strictEqual(canonicalConfig.matchType, 'ALL');
  assert.strictEqual(canonicalConfig.groups.length, 2);
  assert.strictEqual(canonicalConfig.groups[0].conditions.length, 12);
  assert(!('value' in canonicalConfig.groups[0].conditions[2]), 'is_empty/is_not_empty must drop value');

  // 3. Parameterized SQL builder never interpolates values raw & scopes to orgId
  const injectionValue = "India' OR 1=1 -- ";
  const { resolved: injResolved } = validateAndResolveFilterConfig(
    {
      matchType: 'ALL',
      groups: [{ matchType: 'ALL', conditions: [{ field: 'country', operator: 'is', value: injectionValue }] }],
    },
    CUSTOM_FIELD_DEFS,
  );
  const injSql = buildSegmentWhereSql(ORG_A, injResolved, { eligibleOnly: true });
  assert(!injSql.sql.includes(injectionValue), 'User value must NEVER be interpolated directly into SQL');
  assert(injSql.values.includes(ORG_A), 'SQL parameters must bind organizationId');
  assert(injSql.values.includes(injectionValue.trim()), 'SQL parameters must bind trimmed user value safely');
  assert(injSql.sql.includes('c.deleted_at IS NULL'), 'Must exclude soft-deleted contacts');

  // 4. Campaign eligibility SQL strictly enforces verification + consent + freshness + suppression
  const eligSql = buildCampaignEligibilitySql(ORG_A, { includeCatchAll: true });
  assert(eligSql.sql.includes("c.consent_status = 'GRANTED'"));
  assert(eligSql.sql.includes('email_verifications'));
  assert(eligSql.sql.includes('UTC_TIMESTAMP()'));
  assert(eligSql.values.includes('DISPOSABLE'));
  assert(eligSql.values.includes('ROLE_BASED'));
  assert(eligSql.values.includes('GLOBAL_SUPPRESSION'));
  assert(eligSql.values.includes('UNSUBSCRIBED'));
  assert(eligSql.values.includes('CATCH_ALL'));

  const validOnlySql = buildCampaignEligibilitySql(ORG_A, { includeCatchAll: false });
  assert(!validOnlySql.values.includes('CATCH_ALL'), 'includeCatchAll=false must exclude CATCH_ALL');

  // 5. Rejects invalid filter configs
  const badCases = [
    // Unknown field
    { matchType: 'ALL', groups: [{ matchType: 'ALL', conditions: [{ field: 'secret_col', operator: 'is', value: 'x' }] }] },
    // SQL injection in custom field key
    { matchType: 'ALL', groups: [{ matchType: 'ALL', conditions: [{ field: 'cf:a;DROP TABLE contacts', operator: 'is', value: 'x' }] }] },
    // Non-existent custom field for org
    { matchType: 'ALL', groups: [{ matchType: 'ALL', conditions: [{ field: 'cf:missing_field', operator: 'is', value: 'x' }] }] },
    // Operator mismatch for field type
    { matchType: 'ALL', groups: [{ matchType: 'ALL', conditions: [{ field: 'country', operator: 'greater_than', value: 10 }] }] },
    // Invalid UUID for listId
    { matchType: 'ALL', groups: [{ matchType: 'ALL', conditions: [{ field: 'listId', operator: 'in_list', value: 'not-a-uuid' }] }] },
    // Invalid enum value
    { matchType: 'ALL', groups: [{ matchType: 'ALL', conditions: [{ field: 'consentStatus', operator: 'is', value: 'OPTED_IN_MAGIC' }] }] },
    // Invalid dropdown option
    { matchType: 'ALL', groups: [{ matchType: 'ALL', conditions: [{ field: 'cf:plan_tier', operator: 'is', value: 'UnknownTier' }] }] },
    // Invalid date
    { matchType: 'ALL', groups: [{ matchType: 'ALL', conditions: [{ field: 'cf:signup_date', operator: 'before', value: '2026-99-99' }] }] },
    // in_last_days out of bounds
    { matchType: 'ALL', groups: [{ matchType: 'ALL', conditions: [{ field: 'cf:signup_date', operator: 'in_last_days', value: 99999 }] }] },
  ];
  for (const bad of badCases) {
    assert.throws(
      () => validateAndResolveFilterConfig(bad, CUSTOM_FIELD_DEFS),
      BadRequestException,
      `Expected BadRequestException for ${JSON.stringify(bad)}`,
    );
  }

  // 6. Enforce group/condition count limits (max 5 groups, max 50 total)
  const tooManyGroups = {
    matchType: 'ALL',
    groups: Array.from({ length: 6 }, () => ({
      matchType: 'ALL',
      conditions: [{ field: 'country', operator: 'is', value: 'India' }],
    })),
  };
  assert.strictEqual(segmentFilterConfigSchema.safeParse(tooManyGroups).success, false);

  // 7. Reject client-supplied organizationId in createSegmentSchema (.strict())
  assert.strictEqual(
    createSegmentSchema.safeParse({
      name: 'Spoof',
      organizationId: ORG_B,
      filterConfig: { matchType: 'ALL', groups: [{ matchType: 'ALL', conditions: [{ field: 'country', operator: 'is', value: 'US' }] }] },
    }).success,
    false,
  );

  // 8. SegmentsService tenant isolation, CRUD, duplicate, soft delete, catch-all warning
  const store = [];
  const mockPrisma = {
    customFieldDefinition: { findMany: async () => CUSTOM_FIELD_DEFS },
    $queryRaw: async () => [{ totalCount: 5n, eligibleCount: 3n, eligibleValidCount: 2n, eligibleCatchAllCount: 1n }],
    segment: {
      create: async ({ data }) => {
        const rec = { id: `seg-${store.length + 1}`, deletedAt: null, createdAt: new Date(), updatedAt: new Date(), ...data };
        store.push(rec);
        return rec;
      },
      findFirst: async ({ where }) =>
        store.find(
          (s) =>
            s.id === where.id &&
            s.organizationId === where.organizationId &&
            (where.deletedAt === undefined || s.deletedAt === where.deletedAt),
        ) || null,
      findMany: async ({ where }) =>
        store.filter((s) => s.organizationId === where.organizationId && s.deletedAt === null),
      count: async ({ where }) =>
        store.filter((s) => s.organizationId === where.organizationId && s.deletedAt === null).length,
      update: async ({ where, data }) => {
        const rec = store.find((s) => s.id === where.id);
        Object.assign(rec, data, { updatedAt: new Date() });
        return rec;
      },
      updateMany: async ({ where, data }) => {
        const rec = store.find(
          (s) => s.id === where.id && s.organizationId === where.organizationId && s.deletedAt === null,
        );
        if (rec) Object.assign(rec, data);
        return { count: rec ? 1 : 0 };
      },
    },
  };

  const service = new SegmentsService(mockPrisma);
  const created = await service.createSegment(
    { userId: USER_ID, organizationId: ORG_A },
    {
      name: 'India Verified',
      description: 'Test segment',
      filterConfig: {
        matchType: 'ALL',
        groups: [{ matchType: 'ALL', conditions: [{ field: 'country', operator: 'is', value: 'India' }] }],
      },
    },
  );
  assert.strictEqual(created.organizationId, ORG_A);
  assert.strictEqual(created.counts.totalCount, 5);
  assert.strictEqual(created.counts.eligibleCount, 3);
  assert.strictEqual(created.counts.eligibleCatchAllCount, 1);
  assert.strictEqual(created.counts.warnings.length, 1);
  assert.strictEqual(created.counts.warnings[0].code, 'CATCH_ALL_INCLUDED');

  // Cross-tenant isolation: ORG_B gets NotFoundException
  await assert.rejects(() => service.getSegmentById(ORG_B, created.id), NotFoundException);
  await assert.rejects(
    () => service.updateSegment({ userId: USER_ID, organizationId: ORG_B }, created.id, { name: 'Hack' }),
    NotFoundException,
  );
  await assert.rejects(() => service.deleteSegment(ORG_B, created.id), NotFoundException);
  await assert.rejects(() => service.getSegmentCount(ORG_B, created.id), NotFoundException);

  // Duplicate
  const dup = await service.duplicateSegment({ userId: USER_ID, organizationId: ORG_A }, created.id);
  assert(dup.name.includes('(Copy)'));

  // Soft delete hides segment
  await service.deleteSegment(ORG_A, created.id);
  await assert.rejects(() => service.getSegmentById(ORG_A, created.id), NotFoundException);

  // Empty resolved SQL check
  assert(resolved.groups.length === 2);

  console.log('SEGMENTS_FOUNDATION_TESTS_PASSED (8/8)');
}

run().catch((err) => {
  console.error('SEGMENTS_FOUNDATION_TEST_FAILED:', err.message || err);
  process.exit(1);
});
