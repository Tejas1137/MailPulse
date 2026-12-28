'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  createLandingPageSchema,
  parseWithZod,
} = require('../dist/modules/landing-pages/landing-pages.schemas');
const {
  DoubleOptInService,
  generateOptInToken,
  hashOptInToken,
} = require('../dist/modules/forms/double-opt-in.service');

test('createLandingPageSchema validates sections, strips unsafe HTML, and rejects javascript URLs', () => {
  const valid = parseWithZod(createLandingPageSchema, {
    name: 'Spring Launch',
    publicSlug: 'spring-launch',
    sectionsConfig: [
      {
        id: 'hero_1',
        type: 'HERO',
        content: {
          heading: '<script>alert(1)</script>Launch Day',
          subheading: 'Join us now',
          buttonLabel: 'Reserve Spot',
          buttonUrl: 'https://example.com/register',
        },
      },
      {
        id: 'form_1',
        type: 'SIGNUP_FORM',
        content: { formSlug: 'newsletter-signup' },
      },
    ],
    seoTitle: 'Spring Launch 2026',
    canonicalUrl: 'https://example.com/spring',
  });

  assert.equal(valid.sectionsConfig[0].content.heading.includes('<script>'), false);
  assert.ok(valid.sectionsConfig[0].content.heading.includes('Launch Day'));

  // Reject javascript: button URL
  assert.throws(() =>
    parseWithZod(createLandingPageSchema, {
      name: 'Unsafe CTA',
      publicSlug: 'unsafe-cta',
      sectionsConfig: [
        {
          id: 'hero_1',
          type: 'HERO',
          content: { heading: 'Hi', buttonUrl: 'javascript:alert(1)' },
        },
      ],
    }),
  );

  // Reject client organizationId
  assert.throws(() =>
    parseWithZod(createLandingPageSchema, {
      organizationId: '11111111-1111-4111-8111-111111111111',
      name: 'Spoof',
      publicSlug: 'spoof-lp',
      sectionsConfig: [],
    }),
  );
});

test('DoubleOptIn token generation produces opaque tokens and deterministic HMAC hashes', () => {
  const t1 = generateOptInToken();
  const t2 = generateOptInToken();
  assert.ok(t1.length >= 40);
  assert.notEqual(t1, t2);
  const h1 = hashOptInToken(t1, 'unit-test-secret-123456');
  const h2 = hashOptInToken(t1, 'unit-test-secret-123456');
  assert.equal(h1, h2);
  assert.equal(h1.length, 64);
  assert.notEqual(h1, t1);
});

test('DoubleOptInService enforces atomic single-use confirmation, expiry, and WITHDRAWN consent preservation', async () => {
  const secret = 'unit-test-secret-123456';
  const rawToken = generateOptInToken();
  const tokenHash = hashOptInToken(rawToken, secret);

  const tokenRow = {
    id: 'tok_1',
    organizationId: 'org_1',
    contactId: 'c_1',
    formId: 'f_1',
    submissionId: 's_1',
    tokenHash,
    status: 'PENDING',
    consentSource: 'form:newsletter',
    expiresAt: new Date(Date.now() + 3600000),
    createdAt: new Date(),
  };

  let contactConsent = 'WITHDRAWN';
  let submissionUpdated = null;

  const mockPrisma = {
    $transaction: async (fn) => fn(mockPrisma),
    doubleOptInToken: {
      findUnique: async () => tokenRow,
      updateMany: async ({ where, data }) => {
        if (tokenRow.status !== where.status) return { count: 0 };
        Object.assign(tokenRow, data);
        return { count: 1 };
      },
    },
    contact: {
      findFirst: async () => ({ id: 'c_1', consentStatus: contactConsent, status: 'UNSUBSCRIBED' }),
      update: async ({ data }) => {
        contactConsent = data.consentStatus;
      },
    },
    formSubmission: {
      update: async ({ data }) => {
        submissionUpdated = data;
      },
    },
    pageAnalyticsEvent: {
      create: async () => ({}),
    },
  };

  const svc = new DoubleOptInService(mockPrisma, { get: () => secret });

  // First confirm succeeds but PRESERVES WITHDRAWN consent!
  const res = await svc.confirmToken(rawToken);
  assert.equal(res.confirmed, true);
  assert.equal(res.consentUpdated, false);
  assert.equal(contactConsent, 'WITHDRAWN');
  assert.equal(submissionUpdated.optInStatus, 'CONFIRMED');
  assert.equal(submissionUpdated.doubleOptInPending, false);

  // Replay MUST be rejected
  await assert.rejects(() => svc.confirmToken(rawToken), /already been used/i);

  // Expired token MUST be rejected
  const expToken = generateOptInToken();
  const expRow = {
    id: 'tok_2',
    organizationId: 'org_1',
    contactId: 'c_2',
    tokenHash: hashOptInToken(expToken, secret),
    status: 'PENDING',
    expiresAt: new Date(Date.now() - 60000),
    createdAt: new Date(),
  };
  mockPrisma.doubleOptInToken.findUnique = async () => expRow;
  mockPrisma.doubleOptInToken.updateMany = async ({ data }) => {
    Object.assign(expRow, data);
    return { count: 1 };
  };
  await assert.rejects(() => svc.confirmToken(expToken), /expired/i);
});
