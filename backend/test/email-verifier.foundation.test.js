'use strict';

const assert = require('assert');
const { BadRequestException, ServiceUnavailableException } = require('@nestjs/common');
const {
  EmailVerificationPolicyService,
} = require('../dist/modules/email-verifier/email-verification-policy.service');
const {
  mapZeroBounceStatus,
  mapZeroBounceSubStatus,
  ZeroBounceProvider,
} = require('../dist/modules/email-verifier/providers/zerobounce.provider');
const { EmailVerifierService } = require('../dist/modules/email-verifier/email-verifier.service');
const { ContactListsService } = require('../dist/modules/contacts/contact-lists.service');
const {
  parseEmailsFromUploadedFile,
  validateVerifierUploadFile,
} = require('../dist/modules/email-verifier/email-file-parser.util');
const ExcelJS = require('exceljs');

const ORG_A = '11111111-1111-4111-8111-111111111111';
const ORG_B = '22222222-2222-4222-8222-222222222222';

function makeConfig(overrides = {}) {
  const map = {
    'emailVerifier.provider': 'none',
    'emailVerifier.apiKey': null,
    'emailVerifier.timeoutMs': 1000,
    'emailVerifier.freshnessDays': 30,
    ...overrides,
  };
  return { get: (k) => map[k] };
}

function makeRecord(status, subStatus = 'NONE', expiresOffsetMs = 60 * 60 * 1000) {
  return {
    id: 'v-1',
    organizationId: ORG_A,
    normalizedEmail: 'test@example.com',
    status,
    subStatus,
    verifiedAt: new Date(),
    expiresAt: new Date(Date.now() + expiresOffsetMs),
  };
}

async function run() {
  const policy = new EmailVerificationPolicyService(makeConfig());

  // 1. Primary status acceptance matrix
  assert.strictEqual(policy.evaluateVerificationRecord(makeRecord('VALID')).allowed, true);
  assert.strictEqual(policy.evaluateVerificationRecord(makeRecord('VALID')).warning, null);

  const catchAll = policy.evaluateVerificationRecord(makeRecord('CATCH_ALL'));
  assert.strictEqual(catchAll.allowed, true);
  assert(catchAll.warning && catchAll.warning.includes('Catch-all'), 'CATCH_ALL must emit warning');
  assert.strictEqual(catchAll.classification, 'CATCH_ALL');

  for (const blocked of ['INVALID', 'UNKNOWN', 'SPAMTRAP', 'ABUSE', 'DO_NOT_MAIL']) {
    const decision = policy.evaluateVerificationRecord(makeRecord(blocked));
    assert.strictEqual(decision.allowed, false, `${blocked} must NOT be allowed`);
  }

  // 2. Sub-status risk flag rejections override VALID/CATCH_ALL
  for (const flag of [
    'DISPOSABLE',
    'ROLE_BASED',
    'ROLE_BASED_CATCH_ALL',
    'GLOBAL_SUPPRESSION',
    'TOXIC',
    'POSSIBLE_TRAP',
  ]) {
    const decision = policy.evaluateVerificationRecord(makeRecord('VALID', flag));
    assert.strictEqual(decision.allowed, false, `Sub-status ${flag} must be rejected`);
  }

  // 3. Unverified & expired records rejected
  assert.strictEqual(policy.evaluateVerificationRecord(null).code, 'UNVERIFIED');
  assert.strictEqual(
    policy.evaluateVerificationRecord(makeRecord('VALID', 'NONE', -1000)).code,
    'VERIFICATION_EXPIRED',
  );

  // 4. Provider mapping maps unknown strings safely to UNKNOWN
  assert.strictEqual(mapZeroBounceStatus('valid'), 'VALID');
  assert.strictEqual(mapZeroBounceStatus('catch-all'), 'CATCH_ALL');
  assert.strictEqual(mapZeroBounceStatus('mystery_status'), 'UNKNOWN');
  assert.strictEqual(mapZeroBounceSubStatus('disposable'), 'DISPOSABLE');
  assert.strictEqual(mapZeroBounceSubStatus('role_based_catch_all'), 'ROLE_BASED_CATCH_ALL');
  assert.strictEqual(mapZeroBounceSubStatus('brand_new_flag'), 'OTHER');

  // 5. Provider not configured -> PROVIDER_NOT_CONFIGURED (never fakes VALID)
  const unconfiguredVerifier = new EmailVerifierService(
    { emailVerification: { findUnique: async () => null } },
    makeConfig({ 'emailVerifier.provider': 'none' }),
    {},
    policy,
    new ZeroBounceProvider(),
  );
  assert.strictEqual(unconfiguredVerifier.getStatus().configured, false);
  assert.strictEqual(unconfiguredVerifier.getStatus().code, 'PROVIDER_NOT_CONFIGURED');
  await assert.rejects(
    () => unconfiguredVerifier.checkSingleEmail(ORG_A, { email: 'alice@example.com' }),
    ServiceUnavailableException,
  );

  // 6. Fresh cached verification reused without calling provider
  let providerCalls = 0;
  const cachedVerifier = new EmailVerifierService(
    {
      emailVerification: {
        findUnique: async () => makeRecord('VALID'),
      },
    },
    makeConfig({ 'emailVerifier.provider': 'zerobounce', 'emailVerifier.apiKey': 'test-key' }),
    {},
    policy,
    { verifyEmail: async () => { providerCalls += 1; throw new Error('Should not call'); } },
  );
  const cachedRes = await cachedVerifier.checkSingleEmail(ORG_A, { email: 'test@example.com' });
  assert.strictEqual(cachedRes.cached, true);
  assert.strictEqual(providerCalls, 0);

  // 7. Manual & bulk ContactListMember gate rejects unverified/invalid/expired/cross-tenant
  const verifications = [
    { organizationId: ORG_A, normalizedEmail: 'valid@example.com', status: 'VALID', subStatus: 'NONE', expiresAt: new Date(Date.now() + 60000) },
    { organizationId: ORG_A, normalizedEmail: 'catchall@example.com', status: 'CATCH_ALL', subStatus: 'NONE', expiresAt: new Date(Date.now() + 60000) },
    { organizationId: ORG_A, normalizedEmail: 'expired@example.com', status: 'VALID', subStatus: 'NONE', expiresAt: new Date(Date.now() - 1000) },
    { organizationId: ORG_B, normalizedEmail: 'otherorg@example.com', status: 'VALID', subStatus: 'NONE', expiresAt: new Date(Date.now() + 60000) },
  ];

  const contacts = [
    { id: 'c-valid', organizationId: ORG_A, email: 'valid@example.com', consentStatus: 'UNKNOWN', deletedAt: null },
    { id: 'c-catchall', organizationId: ORG_A, email: 'catchall@example.com', consentStatus: 'UNKNOWN', deletedAt: null },
    { id: 'c-unverified', organizationId: ORG_A, email: 'unverified@example.com', consentStatus: 'GRANTED', deletedAt: null },
    { id: 'c-expired', organizationId: ORG_A, email: 'expired@example.com', consentStatus: 'UNKNOWN', deletedAt: null },
    { id: 'c-cross', organizationId: ORG_A, email: 'otherorg@example.com', consentStatus: 'UNKNOWN', deletedAt: null },
  ];

  let insertedMembers = [];
  const mockPrisma = {
    contactList: {
      findFirst: async ({ where }) =>
        where.organizationId === ORG_A ? { id: 'list-1' } : null,
    },
    contact: {
      findMany: async ({ where }) =>
        contacts.filter(
          (c) => c.organizationId === where.organizationId && where.id.in.includes(c.id),
        ),
    },
    emailVerification: {
      findMany: async ({ where }) =>
        verifications.filter(
          (v) =>
            v.organizationId === where.organizationId &&
            where.normalizedEmail.in.includes(v.normalizedEmail),
        ),
    },
    contactListMember: {
      createMany: async ({ data }) => {
        insertedMembers.push(...data);
        return { count: data.length };
      },
    },
  };

  const listsService = new ContactListsService(mockPrisma, policy);

  // Valid + Catch-All succeed and return visible warning
  const okAssign = await listsService.assignContactsToList(ORG_A, 'list-1', {
    contactIds: ['c-valid', 'c-catchall'],
  });
  assert.strictEqual(okAssign.catchAllEmails.length, 1);
  assert.strictEqual(okAssign.warnings.length, 1);
  assert.strictEqual(insertedMembers.length, 2);

  // Unverified (even with GRANTED consent!), expired, and cross-tenant verification MUST FAIL!
  insertedMembers = [];
  await assert.rejects(
    () => listsService.assignContactsToList(ORG_A, 'list-1', { contactIds: ['c-unverified'] }),
    BadRequestException,
  );
  await assert.rejects(
    () => listsService.assignContactsToList(ORG_A, 'list-1', { contactIds: ['c-expired'] }),
    BadRequestException,
  );
  await assert.rejects(
    () => listsService.assignContactsToList(ORG_A, 'list-1', { contactIds: ['c-cross'] }),
    BadRequestException,
  );
  assert.strictEqual(insertedMembers.length, 0);

  // 8. Consent remains independent from verification
  assert.strictEqual(contacts[0].consentStatus, 'UNKNOWN');

  // 9. ZeroBounce error classification & secret non-exposure
  const SECRET_KEY = 'zb-super-secret-do-not-leak-123456';
  const origFetch = global.fetch;
  const zbProvider = new ZeroBounceProvider();
  const zbCfg = { provider: 'zerobounce', apiKey: SECRET_KEY, timeoutMs: 250 };

  const assertProviderError = async (fn, expectedCode) => {
    let caught = null;
    try {
      await fn();
    } catch (err) {
      caught = err;
    }
    assert(caught instanceof ServiceUnavailableException, `Expected ServiceUnavailableException for ${expectedCode}`);
    const body = caught.getResponse();
    assert.strictEqual(body.code, expectedCode, `Expected code ${expectedCode}, got ${body.code}`);
    assert(!JSON.stringify(body).includes(SECRET_KEY), `API key must never appear in ${expectedCode} response`);
  };

  try {
    // 9a. Missing API key -> PROVIDER_NOT_CONFIGURED
    await assertProviderError(
      () => zbProvider.verifyEmail('alice@example.com', { provider: 'zerobounce', apiKey: null }),
      'PROVIDER_NOT_CONFIGURED',
    );

    // 9b. HTTP 401 -> PROVIDER_AUTHENTICATION_FAILED (no retry)
    let authCalls = 0;
    global.fetch = async () => {
      authCalls += 1;
      return { ok: false, status: 401, json: async () => ({ error: `Bad key ${SECRET_KEY}` }) };
    };
    await assertProviderError(
      () => zbProvider.verifyEmail('alice@example.com', zbCfg),
      'PROVIDER_AUTHENTICATION_FAILED',
    );
    assert.strictEqual(authCalls, 1, 'Auth failure must not retry');

    // 9c. HTTP 200 with ZeroBounce { error: 'Invalid API key' } -> PROVIDER_AUTHENTICATION_FAILED
    global.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({ error: `Invalid API key ${SECRET_KEY} or out of credits` }),
    });
    await assertProviderError(
      () => zbProvider.verifyEmail('alice@example.com', zbCfg),
      'PROVIDER_AUTHENTICATION_FAILED',
    );

    // 9d. HTTP 429 -> PROVIDER_RATE_LIMITED
    global.fetch = async () => ({
      ok: false,
      status: 429,
      json: async () => ({ error: 'Too many requests' }),
    });
    await assertProviderError(
      () => zbProvider.verifyEmail('alice@example.com', zbCfg),
      'PROVIDER_RATE_LIMITED',
    );

    // 9e. AbortError timeout -> PROVIDER_TIMEOUT
    global.fetch = async () => {
      const err = new Error('The operation was aborted');
      err.name = 'AbortError';
      throw err;
    };
    await assertProviderError(
      () => zbProvider.verifyEmail('alice@example.com', zbCfg),
      'PROVIDER_TIMEOUT',
    );

    // 9f. HTTP 503 -> PROVIDER_UNAVAILABLE
    global.fetch = async () => ({
      ok: false,
      status: 503,
      json: async () => ({}),
    });
    await assertProviderError(
      () => zbProvider.verifyEmail('alice@example.com', zbCfg),
      'PROVIDER_UNAVAILABLE',
    );

    // 9g. HTTP 200 valid with sub_status: null -> maps cleanly to VALID / NONE
    global.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        status: 'valid',
        sub_status: null,
        free_email: false,
        mx_found: 'true',
        smtp_provider: 'google',
        domain_age_days: '3650',
      }),
    });
    const okResult = await zbProvider.verifyEmail('valid@example.com', zbCfg);
    assert.strictEqual(okResult.status, 'VALID');
    assert.strictEqual(okResult.subStatus, 'NONE');
    assert.strictEqual(okResult.sanitizedResponse.mx_found, true);
  } finally {
    global.fetch = origFetch;
  }

  console.log('EMAIL_VERIFIER_FOUNDATION_TESTS_PASSED (9/9)');

  // 10. Multi-format email file parser (.xlsx, .csv, .tsv, .txt, headerless, rejections)
  {
    // 10a. .xlsx with multiple columns + duplicates + invalid row + uppercase normalization
    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet('Leads');
    sheet.addRow(['Full Name', 'Work Email', 'Company']);
    sheet.addRow(['Alice', 'ALICE@Example.com', 'Acme']);
    sheet.addRow(['Alice Dup', 'alice@example.com', 'Acme']);
    sheet.addRow(['Bad', 'not-an-email', 'BadCo']);
    sheet.addRow(['Bob', { text: 'bob@example.com', hyperlink: 'mailto:bob@example.com' }, 'Beta']);
    const xlsxBuf = Buffer.from(await wb.xlsx.writeBuffer());

    const xlsxRes = await parseEmailsFromUploadedFile({
      originalname: 'leads.xlsx',
      mimetype: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: xlsxBuf,
    });
    assert.strictEqual(xlsxRes.format, 'xlsx');
    assert.strictEqual(xlsxRes.suggestedColumn, 'Work Email');
    assert.strictEqual(xlsxRes.hasHeaderRow, true);
    assert.deepStrictEqual(xlsxRes.emails, ['alice@example.com', 'bob@example.com']);
    assert.strictEqual(xlsxRes.duplicateCount, 1);
    assert.strictEqual(xlsxRes.invalidSyntaxCount, 1);

    // 10b. .csv with headers + custom column override
    const csvBuf = Buffer.from(
      'Primary,Backup\none@example.com,alt1@example.com\ntwo@example.com,alt2@example.com\n',
      'utf8',
    );
    const csvRes = await parseEmailsFromUploadedFile(
      { originalname: 'list.csv', mimetype: 'text/csv', buffer: csvBuf },
      'Backup',
    );
    assert.strictEqual(csvRes.format, 'csv');
    assert.strictEqual(csvRes.selectedColumn, 'Backup');
    assert.deepStrictEqual(csvRes.emails, ['alt1@example.com', 'alt2@example.com']);

    // 10c. .tsv tab-separated file
    const tsvBuf = Buffer.from('Name\tEmail\nJane\tjane@example.com\n', 'utf8');
    const tsvRes = await parseEmailsFromUploadedFile({
      originalname: 'list.tsv',
      mimetype: 'text/tab-separated-values',
      buffer: tsvBuf,
    });
    assert.strictEqual(tsvRes.format, 'tsv');
    assert.deepStrictEqual(tsvRes.emails, ['jane@example.com']);

    // 10d. .txt mixed delimiters + embedded email extraction
    const txtBuf = Buffer.from('John <john@example.com>\nmarry@example.com; JOHN@example.com, badrow', 'utf8');
    const txtRes = await parseEmailsFromUploadedFile({
      originalname: 'emails.txt',
      mimetype: 'text/plain',
      buffer: txtBuf,
    });
    assert.strictEqual(txtRes.format, 'txt');
    assert.deepStrictEqual(txtRes.emails, ['john@example.com', 'marry@example.com']);
    assert.strictEqual(txtRes.duplicateCount, 1);
    assert.strictEqual(txtRes.invalidSyntaxCount, 1);

    // 10e. Rejected formats: PDF, legacy XLS, DOCX, empty, NUL binary
    assert.throws(() =>
      validateVerifierUploadFile({
        originalname: 'report.pdf',
        mimetype: 'application/pdf',
        buffer: Buffer.from('%PDF-1.4 fake'),
      }),
    );
    assert.throws(() =>
      validateVerifierUploadFile({
        originalname: 'legacy.xls',
        mimetype: 'application/vnd.ms-excel',
        buffer: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0x00]),
      }),
    );
    assert.throws(() =>
      validateVerifierUploadFile({
        originalname: 'empty.csv',
        mimetype: 'text/csv',
        buffer: Buffer.alloc(0),
      }),
    );
    assert.throws(() =>
      validateVerifierUploadFile({
        originalname: 'fake.csv',
        mimetype: 'text/csv',
        buffer: Buffer.from('hello\x00world'),
      }),
    );
    assert.throws(() =>
      validateVerifierUploadFile({
        originalname: 'doc.docx',
        mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        buffer: Buffer.from([0x50, 0x4b, 0x03, 0x04]),
      }),
    );
  }
  console.log('EMAIL_FILE_PARSER_TESTS_PASSED (10/10)');
}

run().catch((err) => {
  console.error('EMAIL_VERIFIER_FOUNDATION_TEST_FAILED:', err.message || err);
  process.exit(1);
});
