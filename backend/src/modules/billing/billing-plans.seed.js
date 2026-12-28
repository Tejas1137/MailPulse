import { ENTITLEMENT_KEYS, PLAN_CODES } from './billing.constants';

/**
 * Development placeholder plan catalog.
 *
 * IMPORTANT: Prices below are explicitly flagged `isDevPlaceholder: true` and are
 * NOT final commercial pricing. Modify them via database / admin tooling before
 * launching a real payment gateway integration.
 */
export const DEFAULT_PLAN_DEFINITIONS = Object.freeze([
  {
    code: PLAN_CODES.FREE,
    name: 'Free',
    description: 'Explore MailPulse with essential email marketing limits.',
    sortOrder: 1,
    isDevDefault: true,
    prices: [
      { currency: 'USD', billingInterval: 'MONTHLY', amountMinor: 0 },
      { currency: 'USD', billingInterval: 'ANNUAL', amountMinor: 0 },
      { currency: 'INR', billingInterval: 'MONTHLY', amountMinor: 0 },
      { currency: 'INR', billingInterval: 'ANNUAL', amountMinor: 0 },
    ],
    entitlements: [
      { featureKey: ENTITLEMENT_KEYS.ACTIVE_CONTACTS, limitValue: 500n, softLimitRatio: 80, limitMode: 'HARD' },
      { featureKey: ENTITLEMENT_KEYS.EMAILS_SENT, limitValue: 1000n, softLimitRatio: 80, limitMode: 'HARD' },
      { featureKey: ENTITLEMENT_KEYS.CAMPAIGN_SENDS, limitValue: 10n, softLimitRatio: 80, limitMode: 'HARD' },
      { featureKey: ENTITLEMENT_KEYS.TEAM_MEMBERS, limitValue: 2n, softLimitRatio: 80, limitMode: 'HARD' },
      { featureKey: ENTITLEMENT_KEYS.API_REQUESTS, limitValue: 1000n, softLimitRatio: 80, limitMode: 'SOFT' },
      { featureKey: ENTITLEMENT_KEYS.EMAIL_TEMPLATES, limitValue: 5n, softLimitRatio: 80, limitMode: 'HARD' },
      { featureKey: ENTITLEMENT_KEYS.FORMS, limitValue: 3n, softLimitRatio: 80, limitMode: 'HARD' },
      { featureKey: ENTITLEMENT_KEYS.LANDING_PAGES, limitValue: 2n, softLimitRatio: 80, limitMode: 'HARD' },
      { featureKey: ENTITLEMENT_KEYS.STORAGE_BYTES, limitValue: 52428800n, softLimitRatio: 80, limitMode: 'HARD' },
    ],
  },
  {
    code: PLAN_CODES.STARTER,
    name: 'Starter',
    description: 'For growing businesses running regular campaigns and forms.',
    sortOrder: 2,
    isDevDefault: false,
    prices: [
      { currency: 'USD', billingInterval: 'MONTHLY', amountMinor: 1900 },
      { currency: 'USD', billingInterval: 'ANNUAL', amountMinor: 18240 },
      { currency: 'INR', billingInterval: 'MONTHLY', amountMinor: 159900 },
      { currency: 'INR', billingInterval: 'ANNUAL', amountMinor: 1535000 },
    ],
    entitlements: [
      { featureKey: ENTITLEMENT_KEYS.ACTIVE_CONTACTS, limitValue: 5000n, softLimitRatio: 80, limitMode: 'HARD' },
      { featureKey: ENTITLEMENT_KEYS.EMAILS_SENT, limitValue: 25000n, softLimitRatio: 80, limitMode: 'HARD' },
      { featureKey: ENTITLEMENT_KEYS.CAMPAIGN_SENDS, limitValue: 50n, softLimitRatio: 80, limitMode: 'HARD' },
      { featureKey: ENTITLEMENT_KEYS.TEAM_MEMBERS, limitValue: 5n, softLimitRatio: 80, limitMode: 'HARD' },
      { featureKey: ENTITLEMENT_KEYS.API_REQUESTS, limitValue: 25000n, softLimitRatio: 80, limitMode: 'SOFT' },
      { featureKey: ENTITLEMENT_KEYS.EMAIL_TEMPLATES, limitValue: 25n, softLimitRatio: 80, limitMode: 'HARD' },
      { featureKey: ENTITLEMENT_KEYS.FORMS, limitValue: 15n, softLimitRatio: 80, limitMode: 'HARD' },
      { featureKey: ENTITLEMENT_KEYS.LANDING_PAGES, limitValue: 10n, softLimitRatio: 80, limitMode: 'HARD' },
      { featureKey: ENTITLEMENT_KEYS.STORAGE_BYTES, limitValue: 524288000n, softLimitRatio: 80, limitMode: 'HARD' },
    ],
  },
  {
    code: PLAN_CODES.GROWTH,
    name: 'Growth',
    description: 'Expanded capacity for multi-channel automations, teams, and APIs.',
    sortOrder: 3,
    isDevDefault: false,
    prices: [
      { currency: 'USD', billingInterval: 'MONTHLY', amountMinor: 4900 },
      { currency: 'USD', billingInterval: 'ANNUAL', amountMinor: 47040 },
      { currency: 'INR', billingInterval: 'MONTHLY', amountMinor: 399900 },
      { currency: 'INR', billingInterval: 'ANNUAL', amountMinor: 3839000 },
    ],
    entitlements: [
      { featureKey: ENTITLEMENT_KEYS.ACTIVE_CONTACTS, limitValue: 25000n, softLimitRatio: 80, limitMode: 'HARD' },
      { featureKey: ENTITLEMENT_KEYS.EMAILS_SENT, limitValue: 150000n, softLimitRatio: 80, limitMode: 'HARD' },
      { featureKey: ENTITLEMENT_KEYS.CAMPAIGN_SENDS, limitValue: 250n, softLimitRatio: 80, limitMode: 'HARD' },
      { featureKey: ENTITLEMENT_KEYS.TEAM_MEMBERS, limitValue: 15n, softLimitRatio: 80, limitMode: 'HARD' },
      { featureKey: ENTITLEMENT_KEYS.API_REQUESTS, limitValue: 250000n, softLimitRatio: 80, limitMode: 'SOFT' },
      { featureKey: ENTITLEMENT_KEYS.EMAIL_TEMPLATES, limitValue: 100n, softLimitRatio: 80, limitMode: 'HARD' },
      { featureKey: ENTITLEMENT_KEYS.FORMS, limitValue: 75n, softLimitRatio: 80, limitMode: 'HARD' },
      { featureKey: ENTITLEMENT_KEYS.LANDING_PAGES, limitValue: 50n, softLimitRatio: 80, limitMode: 'HARD' },
      { featureKey: ENTITLEMENT_KEYS.STORAGE_BYTES, limitValue: 2147483648n, softLimitRatio: 80, limitMode: 'HARD' },
    ],
  },
  {
    code: PLAN_CODES.ENTERPRISE,
    name: 'Enterprise',
    description: 'Unlimited configurable capacity and dedicated onboarding (custom quote).',
    sortOrder: 4,
    isDevDefault: false,
    prices: [
      { currency: 'USD', billingInterval: 'MONTHLY', amountMinor: 0 },
      { currency: 'USD', billingInterval: 'ANNUAL', amountMinor: 0 },
      { currency: 'INR', billingInterval: 'MONTHLY', amountMinor: 0 },
      { currency: 'INR', billingInterval: 'ANNUAL', amountMinor: 0 },
    ],
    entitlements: [
      { featureKey: ENTITLEMENT_KEYS.ACTIVE_CONTACTS, limitValue: null, softLimitRatio: null, limitMode: 'SOFT' },
      { featureKey: ENTITLEMENT_KEYS.EMAILS_SENT, limitValue: null, softLimitRatio: null, limitMode: 'SOFT' },
      { featureKey: ENTITLEMENT_KEYS.CAMPAIGN_SENDS, limitValue: null, softLimitRatio: null, limitMode: 'SOFT' },
      { featureKey: ENTITLEMENT_KEYS.TEAM_MEMBERS, limitValue: null, softLimitRatio: null, limitMode: 'SOFT' },
      { featureKey: ENTITLEMENT_KEYS.API_REQUESTS, limitValue: null, softLimitRatio: null, limitMode: 'SOFT' },
      { featureKey: ENTITLEMENT_KEYS.EMAIL_TEMPLATES, limitValue: null, softLimitRatio: null, limitMode: 'SOFT' },
      { featureKey: ENTITLEMENT_KEYS.FORMS, limitValue: null, softLimitRatio: null, limitMode: 'SOFT' },
      { featureKey: ENTITLEMENT_KEYS.LANDING_PAGES, limitValue: null, softLimitRatio: null, limitMode: 'SOFT' },
      { featureKey: ENTITLEMENT_KEYS.STORAGE_BYTES, limitValue: null, softLimitRatio: null, limitMode: 'SOFT' },
    ],
  },
]);

/**
 * Idempotently ensures the 4 initial product plans exist without overwriting
 * customized plan prices or entitlements.
 */
export async function ensureDefaultPlans(prisma) {
  for (const def of DEFAULT_PLAN_DEFINITIONS) {
    const plan = await prisma.plan.upsert({
      where: { code: def.code },
      update: {},
      create: {
        code: def.code,
        name: def.name,
        description: def.description,
        active: true,
        isDevDefault: def.isDevDefault,
        sortOrder: def.sortOrder,
      },
    });

    for (const p of def.prices) {
      await prisma.planPrice.upsert({
        where: {
          planId_currency_billingInterval: {
            planId: plan.id,
            currency: p.currency,
            billingInterval: p.billingInterval,
          },
        },
        update: {},
        create: {
          planId: plan.id,
          currency: p.currency,
          billingInterval: p.billingInterval,
          amountMinor: p.amountMinor,
          isDevPlaceholder: true,
          active: true,
        },
      });
    }

    for (const ent of def.entitlements) {
      await prisma.planEntitlement.upsert({
        where: {
          planId_featureKey: {
            planId: plan.id,
            featureKey: ent.featureKey,
          },
        },
        update: {},
        create: {
          planId: plan.id,
          featureKey: ent.featureKey,
          enabled: true,
          limitValue: ent.limitValue,
          softLimitRatio: ent.softLimitRatio,
          limitMode: ent.limitMode,
        },
      });
    }
  }
}
