'use strict';

const assert = require('assert');
const { BadRequestException, ServiceUnavailableException } = require('@nestjs/common');
const {
  EmailVerificationPolicyService,
} = require('../dist/modules/email-verifier/email-verification-policy.service');
const { ZeroBounceProvider } = require('../dist/modules/email-verifier/providers/zerobounce.provider');
const { EmailVerifierService } = require('../dist/modules/email-verifier/email-verifier.service');
const { ContactListsService } = require('../dist/modules/contacts/contact-lists.service');
const {
  extractMappedContactRow,
  processContactsImport,
  validateContactsImport,
} = require('../dist/modules/imports/processors/contacts-import.processor');
const {
  processListMembersImport,
  validateListMembersImport,
} = require('../dist/modules/imports/processors/list-members-import.processor');
const {
  processTagAssignmentsImport,
  validateTagAssignmentsImport,
} = require('../dist/modules/imports/processors/tag-assignments-import.processor');
const {
  processCustomFieldsImport,
} = require('../dist/modules/imports/processors/custom-fields-import.processor');

const ORG_A = '11111111-1111-4111-8111-111111111111';
const ORG_B = '22222222-2222-4222-8222-222222222222';

function makeVerification(orgId, email, status, subStatus = 'NONE', offsetMs = 3600 * 1000) {
  return {
    id: `v-${orgId}-${email}`,
    organizationId: orgId,
    normalizedEmail: email.toLowerCase(),
    status,
    subStatus,
    verifiedAt: new Date(),
    expiresAt: new Date(Date.now() + offsetMs),
  };
}

function makePrismaFixture() {
  const verifications = [
    makeVerification(ORG_A, 'valid@example.com', 'VALID'),
    makeVerification(ORG_A, 'catchall@example.com', 'CATCH_ALL'),
    makeVerification(ORG_A, 'invalid@example.com', 'INVALID'),
    makeVerification(ORG_A, 'unknown@example.com', 'UNKNOWN'),
    makeVerification(ORG_A, 'spamtrap@example.com', 'SPAMTRAP'),
    makeVerification(ORG_A, 'abuse@example.com', 'ABUSE'),
    makeVerification(ORG_A, 'dnm@example.com', 'DO_NOT_MAIL'),
    makeVerification(ORG_A, 'disposable@example.com', 'VALID', 'DISPOSABLE'),
    makeVerification(ORG_A, 'role@example.com', 'VALID', 'ROLE_BASED'),
    makeVerification(ORG_A, 'roleca@example.com', 'CATCH_ALL', 'ROLE_BASED_CATCH_ALL'),
    makeVerification(ORG_A, 'expired@example.com', 'VALID', 'NONE', -5000),
    // Cross-tenant VALID must NEVER authorize ORG_A!
    makeVerification(ORG_B, 'crossorg@example.com', 'VALID'),
  ];

  const contacts = [];
  const listMembers = [];
  const tags = [{ id: 'tag-1', organizationId: ORG_A, name: 'VIP' }];
  const contactTags = [];
  const customFieldDefs = [];
  const importErrors = [];
  const jobUpdates = [];
  let seq = 1;

  const prisma = {
    emailVerification: {
      async findMany({ where }) {
        return verifications.filter(
          (v) =>
            v.organizationId === where.organizationId &&
            where.normalizedEmail.in.includes(v.normalizedEmail),
        );
      },
      async findUnique() { return null; },
    },
    customFieldDefinition: {
      async findMany({ where }) {
        return customFieldDefs.filter((f) => f.organizationId === where.organizationId);
      },
      async create({ data }) {
        const row = { id: `cf-${seq++}`, ...data };
        customFieldDefs.push(row);
        return row;
      },
    },
    contact: {
      async findMany({ where }) {
        return contacts.filter((c) => {
          if (c.organizationId !== where.organizationId || c.deletedAt !== null) return false;
          if (where.activeEmail?.in && !where.activeEmail.in.includes(c.activeEmail)) return false;
          if (where.id?.in && !where.id.in.includes(c.id)) return false;
          return true;
        });
      },
      async count({ where }) {
        return contacts.filter(
          (c) =>
            c.organizationId === where.organizationId &&
            c.deletedAt === null &&
            (!where.activeEmail?.in || where.activeEmail.in.includes(c.activeEmail)),
        ).length;
      },
      async create({ data }) {
        const row = { id: `c-${seq++}`, ...data, deletedAt: null };
        contacts.push(row);
        return row;
      },
      async update({ where, data }) {
        const row = contacts.find((c) => c.id === where.id);
        Object.assign(row, data);
        return row;
      },
    },
    contactList: {
      async findFirst({ where }) {
        return where.organizationId === ORG_A ? { id: 'list-1', name: 'Main' } : null;
      },
    },
    contactListMember: {
      async createMany({ data }) {
        listMembers.push(...data);
        return { count: data.length };
      },
    },
    tag: {
      async findFirst({ where }) {
        return tags.find((t) => t.organizationId === where.organizationId && (!where.id || t.id === where.id)) || null;
      },
      async findMany({ where }) {
        return tags.filter((t) => t.organizationId === where.organizationId);
      },
    },
    contactTag: {
      async createMany({ data }) {
        contactTags.push(...data);
        return { count: data.length };
      },
    },
    importError: {
      async deleteMany() { importErrors.length = 0; },
      async createMany({ data }) { importErrors.push(...data); },
    },
    importJob: {
      async update({ data }) { jobUpdates.push(data); return data; },
    },
  };

  return { prisma, contacts, listMembers, contactTags, customFieldDefs, importErrors, jobUpdates };
}

async function run() {
  const policy = new EmailVerificationPolicyService(null);

  // 1. Uploaded file spoofed "verified" / "verificationStatus" columns are strictly ignored
  {
    const mapped = extractMappedContactRow(
      { email: 'spoof@example.com', verified: 'true', verificationStatus: 'VALID', isVerified: '1' },
      { email: 'email', verified: 'verified', verificationStatus: 'verificationStatus', isVerified: 'isVerified' },
      [],
    );
    assert(!('verified' in mapped));
    assert(!('verificationStatus' in mapped));
    assert(!('isVerified' in mapped));
  }

  // 2. Provider not configured blocks approval strictly
  {
    const verifier = new EmailVerifierService(
      { emailVerification: { findUnique: async () => null } },
      { get: (k) => (k === 'emailVerifier.provider' ? 'none' : null) },
      {},
      policy,
      new ZeroBounceProvider(),
    );
    await assert.rejects(
      () => verifier.checkSingleEmail(ORG_A, { email: 'valid@example.com' }),
      ServiceUnavailableException,
    );
  }

  const allEmails = [
    'valid@example.com',
    'catchall@example.com',
    'invalid@example.com',
    'unknown@example.com',
    'spamtrap@example.com',
    'abuse@example.com',
    'dnm@example.com',
    'disposable@example.com',
    'role@example.com',
    'roleca@example.com',
    'expired@example.com',
    'missing@example.com',
    'crossorg@example.com',
  ];
  const rows = allEmails.map((email, idx) => ({
    rowNumber: idx + 2,
    values: { email, verified: 'true', verificationStatus: 'VALID' },
  }));

  // 3. contacts-import.processor.js enforces gate + produces exact breakdown
  {
    const fx = makePrismaFixture();
    const val = await validateContactsImport(fx.prisma, ORG_A, rows, { email: 'email' }, {}, policy);
    assert.strictEqual(val.validRows, 2, 'Only VALID and CATCH_ALL may pass');
    assert.strictEqual(val.verificationSummary.validCount, 1);
    assert.strictEqual(val.verificationSummary.catchAllCount, 1);
    assert.strictEqual(val.verificationSummary.invalidCount, 1);
    assert.strictEqual(val.verificationSummary.unknownCount, 1);
    assert.strictEqual(val.verificationSummary.spamtrapCount, 1);
    assert.strictEqual(val.verificationSummary.abuseCount, 1);
    assert.strictEqual(val.verificationSummary.doNotMailCount, 1);
    assert.strictEqual(val.verificationSummary.unverifiedCount, 2); // missing + crossorg!
    assert.strictEqual(val.verificationSummary.expiredCount, 1);
    assert.strictEqual(val.verificationSummary.disposableCount, 1);
    assert.strictEqual(val.verificationSummary.roleBasedCount, 2); // role + roleca
    assert.strictEqual(val.verificationSummary.otherRejectedCount, 0);

    const out = await processContactsImport({
      prisma: fx.prisma,
      job: { id: 'job-c', organizationId: ORG_A, columnMapping: { email: 'email' }, config: { mode: 'CREATE_AND_UPDATE' } },
      rows,
      isCancelled: async () => false,
      verificationPolicy: policy,
    });
    assert.strictEqual(out.counters.createdCount, 2);
    assert.deepStrictEqual(
      fx.contacts.map((c) => c.email).sort(),
      ['catchall@example.com', 'valid@example.com'],
    );
    // Consent MUST remain UNKNOWN even for VALID email!
    assert.strictEqual(fx.contacts[0].consentStatus, 'UNKNOWN');
    assert.strictEqual(fx.contacts[1].consentStatus, 'UNKNOWN');
    assert.strictEqual(fx.importErrors.length, 11);
  }

  // 4. list-members-import.processor.js enforces gate + blocks createMissingContacts for unverified!
  {
    const fx = makePrismaFixture();
    const val = await validateListMembersImport(fx.prisma, ORG_A, rows, { email: 'email' }, { listId: 'list-1' }, policy);
    assert.strictEqual(val.validRows, 2);
    assert.strictEqual(val.verificationSummary.catchAllCount, 1);

    const out = await processListMembersImport({
      prisma: fx.prisma,
      job: {
        id: 'job-l',
        organizationId: ORG_A,
        columnMapping: { email: 'email' },
        config: { listId: 'list-1', createMissingContacts: true },
      },
      rows,
      isCancelled: async () => false,
      verificationPolicy: policy,
    });
    assert.strictEqual(out.counters.createdCount, 2, 'Only VALID & CATCH_ALL may be created');
    assert.strictEqual(fx.listMembers.length, 2);
    assert.strictEqual(out.verificationSummary.spamtrapCount, 1);
    assert.strictEqual(out.verificationSummary.unverifiedCount, 2);
  }

  // 5. tag-assignments-import.processor.js enforces gate (only verified existing contacts get tags!)
  {
    const fx = makePrismaFixture();
    // Seed contacts for ALL emails to prove gate blocks even existing unverified/invalid contacts!
    for (const email of allEmails) {
      fx.contacts.push({
        id: `existing-${email}`,
        organizationId: ORG_A,
        email,
        activeEmail: email,
        deletedAt: null,
      });
    }
    const val = await validateTagAssignmentsImport(fx.prisma, ORG_A, rows, { email: 'email' }, { tagId: 'tag-1' }, policy);
    assert.strictEqual(val.validRows, 2);
    assert.strictEqual(val.verificationSummary.invalidCount, 1);

    const out = await processTagAssignmentsImport({
      prisma: fx.prisma,
      job: {
        id: 'job-t',
        organizationId: ORG_A,
        columnMapping: { email: 'email' },
        config: { tagId: 'tag-1' },
      },
      rows,
      isCancelled: async () => false,
      verificationPolicy: policy,
    });
    assert.strictEqual(fx.contactTags.length, 2);
    assert.strictEqual(out.counters.successfulRows, 2);
    assert.strictEqual(out.counters.failedRows, 11);
  }

  // 6. custom-fields-import.processor.js creates schema defs only (no contacts/emails modified)
  {
    const fx = makePrismaFixture();
    const cfOut = await processCustomFieldsImport({
      prisma: fx.prisma,
      job: {
        id: 'job-cf',
        organizationId: ORG_A,
        columnMapping: { name: 'name', key: 'key', fieldType: 'fieldType', isRequired: 'isRequired', options: 'options' },
        config: {},
      },
      rows: [{ rowNumber: 2, values: { name: 'Score', key: 'lead_score', fieldType: 'NUMBER', isRequired: 'false', options: '' } }],
      isCancelled: async () => false,
    });
    assert.strictEqual(cfOut.counters.createdCount, 1);
    assert.strictEqual(fx.contacts.length, 0);
  }

  // 7. Manual API assignment gate strictly blocks unverified/expired/cross-tenant
  {
    const fx = makePrismaFixture();
    fx.contacts.push({
      id: 'c-unv',
      organizationId: ORG_A,
      email: 'crossorg@example.com',
      activeEmail: 'crossorg@example.com',
      deletedAt: null,
    });
    const listsService = new ContactListsService(fx.prisma, policy);
    await assert.rejects(
      () => listsService.assignContactsToList(ORG_A, 'list-1', { contactIds: ['c-unv'] }),
      BadRequestException,
    );
    assert.strictEqual(fx.listMembers.length, 0);
  }

  // 8. Active verification triggers for missing/expired emails & fails closed on provider error
  {
    const fx = makePrismaFixture();
    const calledEmails = [];
    const mockVerifier = {
      async checkSingleEmail(_orgId, { email, forceRecheck }) {
        calledEmails.push({ email, forceRecheck });
        if (email === 'expired@example.com') {
          return {
            status: 'VALID',
            subStatus: 'NONE',
            expiresAt: new Date(Date.now() + 60000),
            policy: { allowed: true, code: 'APPROVED_VALID', status: 'VALID', subStatus: 'NONE', classification: 'VALID' },
          };
        }
        throw new ServiceUnavailableException({
          code: 'PROVIDER_NOT_CONFIGURED',
          message: 'Provider not configured',
        });
      },
    };

    const out = await processContactsImport({
      prisma: fx.prisma,
      job: {
        id: 'job-active',
        organizationId: ORG_A,
        columnMapping: { email: 'email' },
        config: { mode: 'CREATE_AND_UPDATE' },
      },
      rows: [
        { rowNumber: 2, values: { email: 'valid@example.com' } }, // fresh -> MUST reuse, NOT call provider
        { rowNumber: 3, values: { email: 'expired@example.com' } }, // expired -> calls with forceRecheck=true
        { rowNumber: 4, values: { email: 'brandnew@example.com' } }, // missing -> provider throws -> fail closed!
      ],
      isCancelled: async () => false,
      verificationPolicy: policy,
      emailVerifierService: mockVerifier,
    });
    assert.strictEqual(calledEmails.length, 2, 'Fresh valid email must not re-call provider');
    assert.strictEqual(calledEmails[0].email, 'expired@example.com');
    assert.strictEqual(calledEmails[0].forceRecheck, true);
    assert.strictEqual(out.counters.createdCount, 2);
    assert.strictEqual(out.counters.failedRows, 1);
    assert.strictEqual(out.verificationSummary.providerErrorCount, 1);
    assert.strictEqual(fx.importErrors[0].errorCode, 'PROVIDER_NOT_CONFIGURED');
  }

  console.log('VERIFICATION_GATE_AUDIT_TESTS_PASSED (8/8)');
}

run().catch((err) => {
  console.error('VERIFICATION_GATE_AUDIT_TEST_FAILED:', err.message || err);
  process.exit(1);
});
