'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  calculateInvoiceTotals,
  computeUtcPeriodBounds,
  formatMoneyDisplay,
  USAGE_METRICS,
} = require('../dist/modules/billing/billing.constants');
const {
  billingProfileUpdateSchema,
  requestPlanChangeSchema,
} = require('../dist/modules/billing/billing.schemas');
const {
  UnconfiguredBillingProvider,
} = require('../dist/modules/billing/billing-provider.interface');
const {
  EntitlementService,
} = require('../dist/modules/billing/entitlement.service');
const {
  UsageMeteringService,
} = require('../dist/modules/billing/usage-metering.service');

test('calculateInvoiceTotals computes integer minor units and tax basis points with zero floats', () => {
  const res = calculateInvoiceTotals({
    lines: [
      { description: 'Starter Monthly (Dev)', quantity: 2, unitAmountMinor: 1999 },
      { description: 'Extra Seats', quantity: 1, unitAmountMinor: 500 },
    ],
    taxRateBasisPoints: 1800, // 18.00%
  });
  assert.equal(res.subtotalMinor, 4498);
  assert.equal(Number.isInteger(res.subtotalMinor), true);
  assert.equal(res.taxMinor, 810); // round(4498 * 1800 / 10000) = 810
  assert.equal(res.totalMinor, 5308);
  assert.equal(Number.isInteger(res.totalMinor), true);

  assert.throws(() =>
    calculateInvoiceTotals({
      lines: [{ description: 'Float bad', quantity: 1, unitAmountMinor: 19.99 }],
    }),
  );
});

test('formatMoneyDisplay supports multiple currencies accurately', () => {
  assert.match(formatMoneyDisplay(1900, 'USD'), /19\.00/);
  assert.match(formatMoneyDisplay(159900, 'INR'), /1,599\.00/);
  assert.match(formatMoneyDisplay(2500, 'EUR'), /25\.00/);
  assert.match(formatMoneyDisplay(3000, 'GBP'), /30\.00/);
});

test('computeUtcPeriodBounds produces exact UTC monthly and annual boundaries', () => {
  const ref = new Date('2026-07-15T12:34:56.000Z');
  const mo = computeUtcPeriodBounds(ref, 'MONTHLY');
  assert.equal(mo.periodStart.toISOString(), '2026-07-01T00:00:00.000Z');
  assert.equal(mo.periodEnd.toISOString(), '2026-08-01T00:00:00.000Z');

  const yr = computeUtcPeriodBounds(ref, 'ANNUAL');
  assert.equal(yr.periodStart.toISOString(), '2026-01-01T00:00:00.000Z');
  assert.equal(yr.periodEnd.toISOString(), '2027-01-01T00:00:00.000Z');
});

test('billing Zod schemas reject client-supplied organizationId, invalid country/timezone, and payment status', () => {
  assert.equal(
    billingProfileUpdateSchema.safeParse({ organizationId: 'org-evil', country: 'US' }).success,
    false,
  );
  assert.equal(
    billingProfileUpdateSchema.safeParse({ country: 'USA' }).success,
    false,
  );
  assert.equal(
    billingProfileUpdateSchema.safeParse({ timezone: 'Not/A_Zone' }).success,
    false,
  );
  assert.equal(
    billingProfileUpdateSchema.safeParse({ country: 'in', currency: 'INR', timezone: 'Asia/Kolkata' }).success,
    true,
  );
  assert.equal(
    requestPlanChangeSchema.safeParse({ planCode: 'GROWTH', status: 'PAID' }).success,
    false,
  );
});

test('EntitlementService evaluates trial expiration, grace period, hard/soft limits, and unlimited plans', async () => {
  const now = new Date('2026-12-28T12:00:00Z');
  const mockSvc = new EntitlementService({}, {});

  // Trial expired
  const triExpired = mockSvc.evaluateEffectiveStatus(
    { status: 'TRIALING', trialEndsAt: new Date('2026-12-20T00:00:00Z') },
    now,
  );
  assert.equal(triExpired.status, 'EXPIRED');
  assert.equal(triExpired.isRestricted, true);

  // Past due inside grace period
  const inGrace = mockSvc.evaluateEffectiveStatus(
    {
      status: 'PAST_DUE',
      currentPeriodEndsAt: new Date('2026-12-25T00:00:00Z'),
      gracePeriodEndsAt: new Date('2027-01-02T00:00:00Z'),
    },
    now,
  );
  assert.equal(inGrace.inGracePeriod, true);
  assert.equal(inGrace.isRestricted, false);

  // Past due after grace period -> SUSPENDED
  const pastGrace = mockSvc.evaluateEffectiveStatus(
    {
      status: 'PAST_DUE',
      currentPeriodEndsAt: new Date('2026-12-10T00:00:00Z'),
      gracePeriodEndsAt: new Date('2026-12-17T00:00:00Z'),
    },
    now,
  );
  assert.equal(pastGrace.status, 'SUSPENDED');
  assert.equal(pastGrace.isRestricted, true);

  // Hard limit blocks when exceeded
  const hardPrisma = {
    subscription: {
      findFirst: async () => ({
        status: 'ACTIVE',
        plan: {
          code: 'FREE',
          name: 'Free',
          entitlements: [
            { featureKey: 'active_contacts', enabled: true, limitValue: 500n, softLimitRatio: 80, limitMode: 'HARD' },
            { featureKey: 'api_requests', enabled: true, limitValue: 1000n, softLimitRatio: 80, limitMode: 'SOFT' },
          ],
        },
      }),
    },
    contact: { count: async () => 500 },
    usageRecord: { aggregate: async () => ({ _sum: { quantity: 1005n } }) },
  };
  const hardUsage = new UsageMeteringService(hardPrisma);
  const hardEnt = new EntitlementService(hardPrisma, hardUsage);

  const blocked = await hardEnt.evaluateLimit('org1', USAGE_METRICS.ACTIVE_CONTACTS, { increment: 1 });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.code, 'PLAN_LIMIT_EXCEEDED');
  assert.equal(blocked.currentUsage, 500);
  assert.equal(blocked.limit, 500);

  // Soft limit allows with warning
  const softOk = await hardEnt.evaluateLimit('org1', USAGE_METRICS.API_REQUESTS, { increment: 1 });
  assert.equal(softOk.allowed, true);
  assert.equal(softOk.overSoftLimit, true);
  assert.equal(softOk.warning, true);

  // Enterprise unlimited allows
  const entPrisma = {
    subscription: {
      findFirst: async () => ({
        status: 'ACTIVE',
        plan: {
          code: 'ENTERPRISE',
          name: 'Enterprise',
          entitlements: [
            { featureKey: 'active_contacts', enabled: true, limitValue: null, softLimitRatio: null, limitMode: 'SOFT' },
          ],
        },
      }),
    },
    contact: { count: async () => 999999 },
  };
  const entSvc = new EntitlementService(entPrisma, new UsageMeteringService(entPrisma));
  const unlimitedRes = await entSvc.evaluateLimit('org1', USAGE_METRICS.ACTIVE_CONTACTS, { increment: 1000 });
  assert.equal(unlimitedRes.allowed, true);
  assert.equal(unlimitedRes.unlimited, true);
});

test('UsageMeteringService deduplicates duplicate idempotencyKey via P2002', async () => {
  const seen = new Set();
  const mockDb = {
    subscription: { findFirst: async () => null },
    usageRecord: {
      create: async ({ data }) => {
        if (seen.has(data.idempotencyKey)) {
          const e = new Error('Duplicate');
          e.code = 'P2002';
          throw e;
        }
        seen.add(data.idempotencyKey);
        return { id: 'u1', metricKey: data.metricKey, quantity: data.quantity };
      },
    },
  };
  const svc = new UsageMeteringService(mockDb);
  const r1 = await svc.recordUsageEvent(mockDb, {
    organizationId: 'org1',
    metricKey: USAGE_METRICS.EMAILS_SENT,
    quantity: 1,
    sourceType: 'campaign_recipient',
    sourceId: 'r1',
    idempotencyKey: 'emails_sent:r1',
  });
  const r2 = await svc.recordUsageEvent(mockDb, {
    organizationId: 'org1',
    metricKey: USAGE_METRICS.EMAILS_SENT,
    quantity: 1,
    sourceType: 'campaign_recipient',
    sourceId: 'r1',
    idempotencyKey: 'emails_sent:r1',
  });
  assert.equal(r1.recorded, true);
  assert.equal(r2.recorded, false);
  assert.equal(r2.duplicate, true);
});

test('UnconfiguredBillingProvider explicitly disables real checkout and charges', async () => {
  const provider = new UnconfiguredBillingProvider();
  assert.equal(provider.getStatus().configured, false);
  assert.equal(provider.getStatus().checkoutSupported, false);
  const checkout = await provider.createCheckoutSession();
  assert.equal(checkout.supported, false);
  assert.equal(checkout.code, 'PAYMENT_PROVIDER_NOT_CONFIGURED');
});
