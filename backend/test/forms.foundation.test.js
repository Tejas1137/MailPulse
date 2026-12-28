'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  buildSafeEmbedSnippet,
  buildSubmissionIdempotencyKey,
  createPublicRateLimiter,
  hashRequesterIdentifier,
  isHoneypotTriggered,
  isSafeHttpUrl,
  sanitizePlainText,
} = require('../dist/modules/forms/forms-security.util');
const {
  createFormSchema,
  parseWithZod,
  validateFormConfiguration,
} = require('../dist/modules/forms/forms.schemas');
const {
  validateWorkflowGraph,
} = require('../dist/modules/automations/automation-validator.util');

const UUID_1 = '11111111-1111-4111-8111-111111111111';
const UUID_2 = '22222222-2222-4222-8222-222222222222';

test('sanitizePlainText removes script tags, HTML, and javascript: URIs', () => {
  const dirty = '<script>alert(1)</script><b>Join</b> javascript:evil() Now';
  const clean = sanitizePlainText(dirty, 100);
  assert.equal(clean.includes('<script>'), false);
  assert.equal(clean.includes('<b>'), false);
  assert.equal(clean.toLowerCase().includes('javascript:'), false);
  assert.ok(clean.includes('Join'));
  assert.ok(clean.includes('Now'));
});

test('isSafeHttpUrl allows http/https and rejects javascript/credentials/malformed URLs', () => {
  assert.equal(isSafeHttpUrl('https://mailpulse.app/thanks'), true);
  assert.equal(isSafeHttpUrl('http://localhost:3000/thanks'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeHttpUrl('https://user:pass@evil.example/'), false);
  assert.equal(isSafeHttpUrl('not-a-url'), false);
});

test('createFormSchema validates slugs, required email mapping, dropdown options, and redirect URLs', () => {
  const valid = parseWithZod(createFormSchema, {
    name: 'Newsletter Signup',
    publicSlug: 'newsletter-signup',
    fieldsConfig: [
      {
        key: 'email',
        type: 'EMAIL',
        label: 'Email',
        required: true,
        mappingTarget: 'contact',
        mappingKey: 'email',
      },
      {
        key: 'role',
        type: 'DROPDOWN',
        label: 'Role',
        required: false,
        mappingTarget: 'none',
        options: ['Marketer', 'Founder'],
      },
    ],
    redirectUrl: 'https://example.com/thanks',
  });
  assert.equal(valid.publicSlug, 'newsletter-signup');

  // Reject unsafe redirect URL
  assert.throws(() =>
    parseWithZod(createFormSchema, {
      name: 'Bad Redirect',
      publicSlug: 'bad-redirect',
      redirectUrl: 'javascript:alert(1)',
      fieldsConfig: [
        { key: 'email', type: 'EMAIL', label: 'Email', required: true, mappingTarget: 'contact', mappingKey: 'email' },
      ],
    }),
  );

  // Reject invalid slug
  assert.throws(() =>
    parseWithZod(createFormSchema, {
      name: 'Bad Slug',
      publicSlug: 'Bad Slug!',
      fieldsConfig: [
        { key: 'email', type: 'EMAIL', label: 'Email', required: true, mappingTarget: 'contact', mappingKey: 'email' },
      ],
    }),
  );

  // Reject DROPDOWN with no options
  assert.throws(() =>
    parseWithZod(createFormSchema, {
      name: 'Bad Dropdown',
      publicSlug: 'bad-dropdown',
      fieldsConfig: [
        { key: 'email', type: 'EMAIL', label: 'Email', required: true, mappingTarget: 'contact', mappingKey: 'email' },
        { key: 'pick', type: 'DROPDOWN', label: 'Pick', required: false, mappingTarget: 'none', options: [] },
      ],
    }),
  );

  // Reject client-supplied organizationId
  assert.throws(() =>
    parseWithZod(createFormSchema, {
      organizationId: UUID_1,
      name: 'Spoof',
      publicSlug: 'spoof-form',
      fieldsConfig: [
        { key: 'email', type: 'EMAIL', label: 'Email', required: true, mappingTarget: 'contact', mappingKey: 'email' },
      ],
    }),
  );
});

test('validateFormConfiguration enforces single EMAIL field and warns on double opt-in while SMTP disabled', () => {
  const noEmail = validateFormConfiguration({ fieldsConfig: [] });
  assert.equal(noEmail.valid, false);

  const ok = validateFormConfiguration({
    fieldsConfig: [
      { key: 'email', type: 'EMAIL', label: 'Email', required: true, mappingTarget: 'contact', mappingKey: 'email' },
    ],
    doubleOptInEnabled: true,
    redirectUrl: 'https://example.com/ok',
  });
  assert.equal(ok.valid, true);
  assert.ok(ok.warnings.some((w) => w.code === 'SMTP_DISABLED_DOUBLE_OPT_IN'));
});

test('honeypot, requester hash, idempotency key, rate limiter, and safe embed snippet behave securely', () => {
  assert.equal(isHoneypotTriggered({ _mp_website: 'http://spam.bot' }), true);
  assert.equal(isHoneypotTriggered({ _mp_website: '' }), false);

  const h1 = hashRequesterIdentifier('203.0.113.10', 'Mozilla/5.0');
  assert.equal(h1.length, 64);
  assert.equal(h1.includes('203.0.113.10'), false);

  const k1 = buildSubmissionIdempotencyKey({ formId: UUID_1, normalizedEmail: 'a@example.com', clientSubmissionId: 'req-12345678' });
  const k2 = buildSubmissionIdempotencyKey({ formId: UUID_1, normalizedEmail: 'a@example.com', clientSubmissionId: 'req-12345678' });
  assert.equal(k1, k2);

  const limiter = createPublicRateLimiter({ windowMs: 60000, maxRequests: 2 });
  assert.equal(limiter.check('k').allowed, true);
  assert.equal(limiter.check('k').allowed, true);
  const third = limiter.check('k');
  assert.equal(third.allowed, false);
  assert.ok(third.retryAfterSeconds >= 1);

  const embed = buildSafeEmbedSnippet({
    frontendUrl: 'https://app.mailpulse.io',
    publicSlug: 'welcome-form',
    maxWidth: 600,
  });
  assert.equal(embed.hostedUrl, 'https://app.mailpulse.io/f/welcome-form');
  assert.ok(embed.iframeHtml.includes('sandbox='));
  assert.equal(embed.iframeHtml.includes('<script'), false);
});

test('validateWorkflowGraph recognizes FORM_SUBMITTED trigger and requires formId', () => {
  const missing = validateWorkflowGraph(
    { triggerType: 'FORM_SUBMITTED' },
    [
      { nodeKey: 't1', nodeType: 'TRIGGER', subType: 'FORM_SUBMITTED', label: 'Form', config: {}, nextNodeKey: 'a1' },
      { nodeKey: 'a1', nodeType: 'ACTION', subType: 'ADD_TAG', label: 'Tag', config: { tagId: UUID_2 } },
    ],
  );
  assert.equal(missing.valid, false);
  assert.ok(missing.errors.some((e) => e.code === 'MISSING_TRIGGER_FORM'));

  const valid = validateWorkflowGraph(
    { triggerType: 'FORM_SUBMITTED' },
    [
      { nodeKey: 't1', nodeType: 'TRIGGER', subType: 'FORM_SUBMITTED', label: 'Form', config: { formId: UUID_1 }, nextNodeKey: 'a1' },
      { nodeKey: 'a1', nodeType: 'ACTION', subType: 'ADD_TAG', label: 'Tag', config: { tagId: UUID_2 } },
    ],
  );
  assert.equal(valid.valid, true);
});
