'use strict';

const assert = require('assert');
const {
  BadRequestException,
  ConflictException,
  NotFoundException,
} = require('@nestjs/common');
const {
  createCampaignSchema,
  updateCampaignSchema,
} = require('../dist/modules/campaigns/campaigns.schemas');
const {
  buildRecipientBucketCaseSql,
  formatRecipientSummaryRow,
} = require('../dist/modules/campaigns/campaign-eligibility.util');
const { CampaignsService } = require('../dist/modules/campaigns/campaigns.service');

const ORG_A = '11111111-1111-4111-8111-111111111111';
const ORG_B = '22222222-2222-4222-8222-222222222222';
const USER_A = '33333333-3333-4333-8333-333333333333';
const TPL_A = '44444444-4444-4444-8444-444444444444';

async function run() {
  // 1. Strict schema rejects client-supplied organizationId, compiledHtml, sentCount, fake status
  assert.strictEqual(
    createCampaignSchema.safeParse({ name: 'Test', organizationId: ORG_B }).success,
    false,
  );
  assert.strictEqual(
    createCampaignSchema.safeParse({ name: 'Test', compiledHtml: '<p>hi</p>' }).success,
    false,
  );
  assert.strictEqual(
    createCampaignSchema.safeParse({ name: 'Test', status: 'COMPLETED' }).success,
    false,
  );
  assert.strictEqual(
    updateCampaignSchema.safeParse({ status: 'SENT' }).success,
    false,
  );

  // 2. formatRecipientSummaryRow guarantees ZERO double-counting
  const incl = formatRecipientSummaryRow(
    {
      totalMatching: 12,
      validCount: 3,
      eligibleCatchAllCount: 1,
      catchAllExcludedCount: 0,
      invalidCount: 1,
      unknownCount: 1,
      riskyCount: 1,
      missingOrExpiredCount: 1,
      noConsentCount: 1,
      unsubscribedCount: 1,
      bouncedCount: 1,
      complainedCount: 0,
      suppressedCount: 1,
    },
    true,
  );
  assert.strictEqual(incl.eligibleCount, 4);
  assert.strictEqual(incl.excludedCount, 8);
  assert.strictEqual(incl.eligibleCount + incl.excludedCount, incl.totalMatching);
  assert.strictEqual(incl.catchAllCount, 1);
  assert.strictEqual(incl.warnings.length, 1);
  assert.strictEqual(incl.warnings[0].code, 'CATCH_ALL_INCLUDED');

  const excl = formatRecipientSummaryRow(
    {
      totalMatching: 12,
      validCount: 3,
      eligibleCatchAllCount: 0,
      catchAllExcludedCount: 1,
      invalidCount: 1,
      unknownCount: 1,
      riskyCount: 1,
      missingOrExpiredCount: 1,
      noConsentCount: 1,
      unsubscribedCount: 1,
      bouncedCount: 1,
      complainedCount: 0,
      suppressedCount: 1,
    },
    false,
  );
  assert.strictEqual(excl.eligibleCount, 3);
  assert.strictEqual(excl.excludedCount, 9);
  assert.strictEqual(excl.eligibleCount + excl.excludedCount, excl.totalMatching);
  assert.strictEqual(excl.warnings.length, 0);

  // 3. Bucket SQL checks consent, freshness, suppression, risky statuses, and catch-all mode
  const caseSqlIncl = buildRecipientBucketCaseSql(true);
  assert(caseSqlIncl.sql.includes("c.consent_status <> 'GRANTED'"));
  assert(caseSqlIncl.sql.includes('UTC_TIMESTAMP()'));
  assert(caseSqlIncl.sql.includes('GLOBAL_SUPPRESSION'));
  assert(caseSqlIncl.values.includes('ELIGIBLE_CATCH_ALL'));
  assert(caseSqlIncl.values.includes('DISPOSABLE'));
  assert(caseSqlIncl.values.includes('ROLE_BASED'));

  const caseSqlExcl = buildRecipientBucketCaseSql(false);
  assert(caseSqlExcl.values.includes('CATCH_ALL_EXCLUDED'));

  // 4. CampaignsService CRUD, locking, optimistic concurrency, template ownership, cross-tenant 404
  const store = [];
  const templates = [
    {
      id: TPL_A,
      organizationId: ORG_A,
      name: 'Org A Welcome',
      subject: 'Hello',
      previewText: 'Hi',
      status: 'PUBLISHED',
      compiledHtml: '<html><body>Hello</body></html>',
      deletedAt: null,
    },
  ];
  const mockPrisma = {
    $queryRaw: async () => [
      {
        totalMatching: 2n,
        validCount: 1n,
        eligibleCatchAllCount: 1n,
        catchAllExcludedCount: 0n,
        invalidCount: 0n,
        unknownCount: 0n,
        riskyCount: 0n,
        missingOrExpiredCount: 0n,
        noConsentCount: 0n,
        unsubscribedCount: 0n,
        bouncedCount: 0n,
        complainedCount: 0n,
        suppressedCount: 0n,
      },
    ],
    emailTemplate: {
      findFirst: async ({ where }) =>
        templates.find(
          (t) =>
            t.id === where.id &&
            t.organizationId === where.organizationId &&
            t.deletedAt === null,
        ) || null,
    },
    campaign: {
      findFirst: async ({ where }) =>
        store.find(
          (c) =>
            (where.id === undefined || c.id === where.id) &&
            c.organizationId === where.organizationId &&
            (where.idempotencyKey === undefined || c.idempotencyKey === where.idempotencyKey) &&
            c.deletedAt === null,
        ) || null,
      create: async ({ data }) => {
        const rec = {
          id: `camp-${store.length + 1}`,
          version: 1,
          sentCount: 0,
          deliveredCount: 0,
          deletedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        store.push(rec);
        return rec;
      },
      updateMany: async ({ where, data }) => {
        const rec = store.find(
          (c) =>
            c.id === where.id &&
            c.organizationId === where.organizationId &&
            c.deletedAt === null &&
            (where.version === undefined || c.version === where.version),
        );
        if (!rec) return { count: 0 };
        Object.assign(rec, data, {
          version: data.version?.increment ? rec.version + data.version.increment : rec.version,
        });
        return { count: 1 };
      },
      update: async ({ where, data }) => {
        const rec = store.find((c) => c.id === where.id);
        Object.assign(rec, data);
        return rec;
      },
    },
    $transaction: async (fn) => fn(mockPrisma),
  };

  const service = new CampaignsService(mockPrisma, {});

  // Cross-tenant template rejected
  await assert.rejects(
    () =>
      service.createCampaign(
        { userId: USER_A, organizationId: ORG_B },
        { name: 'Steal Template', templateId: TPL_A },
      ),
    NotFoundException,
  );

  // Create + idempotency dedup
  const created = await service.createCampaign(
    { userId: USER_A, organizationId: ORG_A },
    {
      name: 'Launch Campaign',
      subject: 'Big News',
      fromName: 'MailPulse',
      fromEmail: 'hello@mailpulse.test',
      templateId: TPL_A,
      idempotencyKey: 'idem-001',
    },
  );
  const retried = await service.createCampaign(
    { userId: USER_A, organizationId: ORG_A },
    { name: 'Launch Campaign', idempotencyKey: 'idem-001' },
  );
  assert.strictEqual(created.id, retried.id, 'Idempotency key must prevent duplicate creation');
  assert.strictEqual(created.status, 'DRAFT');
  assert.strictEqual(created.sentCount, 0);

  // Cross-tenant isolation: ORG_B receives NotFoundException
  await assert.rejects(() => service.getCampaignById(ORG_B, created.id), NotFoundException);
  await assert.rejects(() => service.deleteCampaign(ORG_B, created.id), NotFoundException);

  // Validate & mark READY
  const valRes = await service.validateCampaign(
    { userId: USER_A, organizationId: ORG_A },
    created.id,
    { markReady: true, expectedVersion: 1 },
  );
  assert.strictEqual(valRes.ready, true);
  assert.strictEqual(valRes.campaign.status, 'READY');
  assert.strictEqual(valRes.campaign.sentCount, 0, 'Must never simulate sending');
  assert.strictEqual(valRes.warnings.length, 1);

  // Concurrent version conflict rejected with 409 ConflictException
  await assert.rejects(
    () =>
      service.updateCampaign(
        { userId: USER_A, organizationId: ORG_A },
        created.id,
        { name: 'Stale Edit', expectedVersion: 1 },
      ),
    ConflictException,
  );

  // Structural edit on READY campaign resets status back to DRAFT
  const edited = await service.updateCampaign(
    { userId: USER_A, organizationId: ORG_A },
    created.id,
    { subject: 'Updated Subject', expectedVersion: valRes.campaign.version },
  );
  assert.strictEqual(edited.status, 'DRAFT');

  // Sending-locked campaign blocks subject edits
  store[0].status = 'SENDING';
  await assert.rejects(
    () =>
      service.updateCampaign(
        { userId: USER_A, organizationId: ORG_A },
        created.id,
        { subject: 'Illegal Edit' },
      ),
    BadRequestException,
  );

  // Duplicate creates a clean DRAFT copy with sentCount=0
  const dup = await service.duplicateCampaign(
    { userId: USER_A, organizationId: ORG_A },
    created.id,
  );
  assert.strictEqual(dup.status, 'DRAFT');
  assert.strictEqual(dup.sentCount, 0);
  assert(dup.name.includes('(Copy)'));

  // Soft delete hides campaign
  await service.deleteCampaign(ORG_A, dup.id);
  await assert.rejects(() => service.getCampaignById(ORG_A, dup.id), NotFoundException);

  console.log('CAMPAIGNS_FOUNDATION_TESTS_PASSED (4/4 GROUPS)');
}

run().catch((err) => {
  console.error('CAMPAIGNS_FOUNDATION_TEST_FAILED:', err.message || err);
  process.exit(1);
});
