'use strict';

const assert = require('assert');
const {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} = require('@nestjs/common');
const { Reflector } = require('@nestjs/core');
const { PermissionsGuard } = require('../dist/common/guards/permissions.guard');
const { IS_PUBLIC_KEY } = require('../dist/common/decorators/public.decorator');
const {
  OWNER_PERMISSIONS,
  ADMIN_PERMISSIONS,
  EDITOR_PERMISSIONS,
  VIEWER_PERMISSIONS,
} = require('../src/modules/organizations/constants/default-roles');
const {
  createContactSchema,
  createCustomFieldSchema,
  normalizeEmail,
  resolveConsentAndStatus,
  validateCustomFieldsAgainstDefinitions,
} = require('../dist/modules/contacts/contacts.schemas');
const { ContactsService } = require('../dist/modules/contacts/contacts.service');
const { ContactListsService } = require('../dist/modules/contacts/contact-lists.service');
const { TagsService } = require('../dist/modules/contacts/tags.service');
const { CustomFieldsService } = require('../dist/modules/contacts/custom-fields.service');
const { ContactsController } = require('../dist/modules/contacts/contacts.controller');
const { ContactListsController } = require('../dist/modules/contacts/contact-lists.controller');
const { TagsController } = require('../dist/modules/contacts/tags.controller');
const { CustomFieldsController } = require('../dist/modules/contacts/custom-fields.controller');

const ORG_A = '11111111-1111-4111-8111-111111111111';
const ORG_B = '22222222-2222-4222-8222-222222222222';

function createInMemoryPrisma() {
  let seq = 1;
  const nextId = () => `00000000-0000-4000-8000-${String(seq++).padStart(12, '0')}`;

  const state = {
    contacts: [],
    lists: [],
    listMembers: [],
    tags: [],
    contactTags: [],
    customFields: [],
  };

  const matchContact = (row, where = {}) => {
    if (where.id) {
      if (typeof where.id === 'string' && row.id !== where.id) return false;
      if (where.id.in && !where.id.in.includes(row.id)) return false;
    }
    if (where.NOT?.id && row.id === where.NOT.id) return false;
    if (where.organizationId && row.organizationId !== where.organizationId) return false;
    if (where.activeEmail !== undefined && row.activeEmail !== where.activeEmail) return false;
    if (where.deletedAt === null && row.deletedAt !== null) return false;
    if (where.status && row.status !== where.status) return false;
    if (where.consentStatus && row.consentStatus !== where.consentStatus) return false;
    if (where.OR) {
      const ok = where.OR.some((clause) => {
        const [field, cond] = Object.entries(clause)[0];
        return typeof row[field] === 'string' && row[field].includes(cond.contains);
      });
      if (!ok) return false;
    }
    if (where.listMemberships?.some) {
      const s = where.listMemberships.some;
      const ok = state.listMembers.some((m) => {
        const list = state.lists.find((l) => l.id === m.contactListId);
        return (
          m.contactId === row.id &&
          m.organizationId === s.organizationId &&
          m.contactListId === s.contactListId &&
          list &&
          list.deletedAt === null
        );
      });
      if (!ok) return false;
    }
    if (where.tagAssignments?.some) {
      const s = where.tagAssignments.some;
      const ok = state.contactTags.some(
        (t) =>
          t.contactId === row.id &&
          t.organizationId === s.organizationId &&
          t.tagId === s.tagId,
      );
      if (!ok) return false;
    }
    return true;
  };

  const hydrateContact = (row) => ({
    ...row,
    listMemberships: state.listMembers
      .filter((m) => m.contactId === row.id)
      .map((m) => ({
        createdAt: m.createdAt,
        contactList: state.lists.find((l) => l.id === m.contactListId && l.deletedAt === null),
      }))
      .filter((m) => m.contactList),
    tagAssignments: state.contactTags
      .filter((t) => t.contactId === row.id)
      .map((t) => ({
        createdAt: t.createdAt,
        tag: state.tags.find((tg) => tg.id === t.tagId),
      }))
      .filter((t) => t.tag),
  });

  const prisma = {
    contact: {
      async findMany({ where, skip = 0, take = 20, orderBy = [], select }) {
        let rows = state.contacts.filter((r) => matchContact(r, where));
        if (orderBy[0]?.firstName) {
          const dir = orderBy[0].firstName === 'asc' ? 1 : -1;
          rows = rows.sort((a, b) => (a.firstName || '').localeCompare(b.firstName || '') * dir);
        } else if (orderBy[0]?.createdAt) {
          const dir = orderBy[0].createdAt === 'asc' ? 1 : -1;
          rows = rows.sort((a, b) => (a.createdAt - b.createdAt) * dir);
        }
        return rows.slice(skip, skip + take).map((r) => {
          if (select?.id && Object.keys(select).length === 1) return { id: r.id };
          return { ...r };
        });
      },
      async count({ where }) {
        return state.contacts.filter((r) => matchContact(r, where)).length;
      },
      async findFirst({ where, select }) {
        const row = state.contacts.find((r) => matchContact(r, where));
        if (!row) return null;
        return select?.listMemberships ? hydrateContact(row) : { ...row };
      },
      async create({ data }) {
        const row = {
          id: nextId(),
          ...data,
          deletedAt: null,
          createdAt: new Date(Date.now() + seq),
          updatedAt: new Date(Date.now() + seq),
        };
        state.contacts.push(row);
        return hydrateContact(row);
      },
      async update({ where, data }) {
        const row = state.contacts.find((r) => r.id === where.id);
        Object.assign(row, data, { updatedAt: new Date() });
        return hydrateContact(row);
      },
    },
    contactList: {
      async findMany({ where, skip = 0, take = 20 }) {
        return state.lists
          .filter(
            (l) =>
              l.organizationId === where.organizationId &&
              (where.deletedAt === null ? l.deletedAt === null : true) &&
              (!where.name?.contains || l.name.includes(where.name.contains)),
          )
          .slice(skip, skip + take)
          .map((l) => ({
            ...l,
            _count: {
              members: state.listMembers.filter((m) => {
                const c = state.contacts.find((x) => x.id === m.contactId);
                return m.contactListId === l.id && c && c.deletedAt === null;
              }).length,
            },
          }));
      },
      async count({ where }) {
        return state.lists.filter(
          (l) =>
            l.organizationId === where.organizationId &&
            (where.deletedAt === null ? l.deletedAt === null : true),
        ).length;
      },
      async findFirst({ where }) {
        const l = state.lists.find(
          (x) =>
            x.id === where.id &&
            x.organizationId === where.organizationId &&
            (where.deletedAt === null ? x.deletedAt === null : true),
        );
        if (!l) return null;
        return {
          ...l,
          _count: {
            members: state.listMembers.filter((m) => m.contactListId === l.id).length,
          },
        };
      },
      async create({ data }) {
        const row = {
          id: nextId(),
          ...data,
          deletedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        state.lists.push(row);
        return { ...row, _count: { members: 0 } };
      },
      async update({ where, data }) {
        const row = state.lists.find((x) => x.id === where.id);
        Object.assign(row, data, { updatedAt: new Date() });
        return { ...row, _count: { members: 0 } };
      },
    },
    contactListMember: {
      async createMany({ data, skipDuplicates }) {
        let count = 0;
        for (const item of data) {
          const exists = state.listMembers.some(
            (m) =>
              m.organizationId === item.organizationId &&
              m.contactId === item.contactId &&
              m.contactListId === item.contactListId,
          );
          if (exists && skipDuplicates) continue;
          state.listMembers.push({ id: nextId(), ...item, createdAt: new Date() });
          count += 1;
        }
        return { count };
      },
      async deleteMany({ where }) {
        const before = state.listMembers.length;
        state.listMembers = state.listMembers.filter(
          (m) =>
            !(
              m.organizationId === where.organizationId &&
              m.contactListId === where.contactListId &&
              m.contactId === where.contactId
            ),
        );
        return { count: before - state.listMembers.length };
      },
    },
    tag: {
      async findMany({ where }) {
        return state.tags
          .filter(
            (t) =>
              t.organizationId === where.organizationId &&
              (!where.id?.in || where.id.in.includes(t.id)),
          )
          .map((t) => ({
            ...t,
            _count: { assignments: state.contactTags.filter((a) => a.tagId === t.id).length },
          }));
      },
      async findFirst({ where }) {
        return (
          state.tags.find(
            (t) =>
              t.organizationId === where.organizationId &&
              (!where.id || t.id === where.id) &&
              (!where.name || t.name === where.name) &&
              (!where.NOT?.id || t.id !== where.NOT.id),
          ) || null
        );
      },
      async create({ data }) {
        const row = { id: nextId(), ...data, createdAt: new Date(), updatedAt: new Date() };
        state.tags.push(row);
        return { ...row, _count: { assignments: 0 } };
      },
      async update({ where, data }) {
        const row = state.tags.find((t) => t.id === where.id);
        Object.assign(row, data, { updatedAt: new Date() });
        return { ...row, _count: { assignments: 0 } };
      },
      async delete({ where }) {
        state.tags = state.tags.filter((t) => t.id !== where.id);
        state.contactTags = state.contactTags.filter((a) => a.tagId !== where.id);
      },
    },
    contactTag: {
      async createMany({ data, skipDuplicates }) {
        let count = 0;
        for (const item of data) {
          const exists = state.contactTags.some(
            (a) =>
              a.organizationId === item.organizationId &&
              a.contactId === item.contactId &&
              a.tagId === item.tagId,
          );
          if (exists && skipDuplicates) continue;
          state.contactTags.push({ id: nextId(), ...item, createdAt: new Date() });
          count += 1;
        }
        return { count };
      },
      async deleteMany({ where }) {
        const before = state.contactTags.length;
        state.contactTags = state.contactTags.filter(
          (a) =>
            !(
              a.organizationId === where.organizationId &&
              a.contactId === where.contactId &&
              a.tagId === where.tagId
            ),
        );
        return { count: before - state.contactTags.length };
      },
    },
    customFieldDefinition: {
      async findMany({ where }) {
        return state.customFields.filter((f) => f.organizationId === where.organizationId);
      },
      async findFirst({ where }) {
        return (
          state.customFields.find(
            (f) =>
              f.organizationId === where.organizationId &&
              (!where.id || f.id === where.id) &&
              (!where.key || f.key === where.key),
          ) || null
        );
      },
      async create({ data }) {
        const row = { id: nextId(), ...data, createdAt: new Date(), updatedAt: new Date() };
        state.customFields.push(row);
        return row;
      },
      async update({ where, data }) {
        const row = state.customFields.find((f) => f.id === where.id);
        Object.assign(row, data, { updatedAt: new Date() });
        return row;
      },
      async delete({ where }) {
        state.customFields = state.customFields.filter((f) => f.id !== where.id);
      },
    },
  };

  return { prisma, state };
}

function checkPermission(ControllerClass, handlerName, permissions) {
  const reflector = new Reflector();
  const guard = new PermissionsGuard(reflector);
  const ctx = {
    getHandler: () => ControllerClass.prototype[handlerName],
    getClass: () => ControllerClass,
    switchToHttp: () => ({ getRequest: () => ({ user: { role: { permissions } } }) }),
  };
  return guard.canActivate(ctx);
}

async function run() {
  const { prisma, state } = createInMemoryPrisma();
  const contacts = new ContactsService(prisma);
  const mockPolicy = {
    async assertAllEmailsEligible() {
      return { approved: [], rejected: [], warnings: [], catchAllEmails: [] };
    },
  };
  const lists = new ContactListsService(prisma, mockPolicy);
  const tags = new TagsService(prisma);
  const customFields = new CustomFieldsService(prisma);

  // 1. Contact creation, email normalization, safe GDPR/DPDP defaults
  assert.strictEqual(normalizeEmail('  Alice@Example.COM '), 'alice@example.com');
  const parsedCreate = createContactSchema.parse({
    email: '  Alice@Example.COM ',
    firstName: 'Alice',
    lastName: 'Smith',
  });
  const alice = await contacts.createContact(ORG_A, parsedCreate);
  assert.strictEqual(alice.email, 'alice@example.com');
  assert.strictEqual(alice.status, 'PENDING');
  assert.strictEqual(alice.consentStatus, 'UNKNOWN');
  assert.strictEqual(alice.consentedAt, null);

  // 2. Duplicate active email prevention (409)
  await assert.rejects(
    () => contacts.createContact(ORG_A, { email: 'ALICE@example.com' }),
    ConflictException,
  );

  // 3. Same email allowed in different organization
  const aliceB = await contacts.createContact(ORG_B, { email: 'alice@example.com', firstName: 'AliceB' });
  assert.strictEqual(aliceB.organizationId, ORG_B);

  // 4. Consent validation (GDPR / India DPDP)
  assert.throws(
    () => resolveConsentAndStatus({ input: { consentStatus: 'GRANTED' } }),
    BadRequestException,
  );
  assert.throws(
    () =>
      resolveConsentAndStatus({
        input: { status: 'SUBSCRIBED', consentStatus: 'DENIED', consentSource: 'form' },
      }),
    BadRequestException,
  );
  const bob = await contacts.createContact(ORG_A, {
    email: 'bob@example.com',
    firstName: 'Bob',
    status: 'SUBSCRIBED',
    consentStatus: 'GRANTED',
    consentSource: 'signup_form',
  });
  assert.strictEqual(bob.consentStatus, 'GRANTED');
  assert(bob.consentedAt instanceof Date);

  // 5. Contact update & duplicate rename rejection
  const updatedBob = await contacts.updateContact(ORG_A, bob.id, { company: 'Acme Corp' });
  assert.strictEqual(updatedBob.company, 'Acme Corp');
  await assert.rejects(
    () => contacts.updateContact(ORG_A, bob.id, { email: 'alice@example.com' }),
    ConflictException,
  );

  // 6. Soft deletion frees activeEmail so same email can be re-created
  const delAlice = await contacts.deleteContact(ORG_A, alice.id);
  assert.strictEqual(delAlice.deleted, true);
  assert.strictEqual(state.contacts.find((c) => c.id === alice.id).activeEmail, null);
  const aliceRecreated = await contacts.createContact(ORG_A, {
    email: 'alice@example.com',
    firstName: 'AliceNew',
  });
  assert.notStrictEqual(aliceRecreated.id, alice.id);

  // 7. Contact list CRUD, assignment & duplicate prevention
  const listA = await lists.createContactList(ORG_A, { name: 'Newsletter', description: 'Main' });
  await lists.assignContactsToList(ORG_A, listA.id, { contactIds: [bob.id, aliceRecreated.id] });
  await lists.assignContactsToList(ORG_A, listA.id, { contactId: bob.id }); // idempotent
  assert.strictEqual(state.listMembers.filter((m) => m.contactListId === listA.id).length, 2);
  const fetchedList = await lists.getContactListById(ORG_A, listA.id);
  assert.strictEqual(fetchedList.contactCount, 2);

  // 8. Tags CRUD, duplicate rejection, assignment & removal
  const vipTag = await tags.createTag(ORG_A, { name: 'VIP', color: '#10B981' });
  await assert.rejects(() => tags.createTag(ORG_A, { name: 'VIP' }), ConflictException);
  await contacts.assignTagsToContact(ORG_A, bob.id, { tagId: vipTag.id });
  await contacts.assignTagsToContact(ORG_A, bob.id, { tagId: vipTag.id }); // idempotent
  assert.strictEqual(state.contactTags.length, 1);

  // 9. Pagination, search, status, listId, tagId & sort
  const searchRes = await contacts.listContacts(ORG_A, {
    page: 1,
    limit: 10,
    search: 'bob',
    status: 'SUBSCRIBED',
    listId: listA.id,
    tagId: vipTag.id,
    sortBy: 'name',
    sortOrder: 'asc',
  });
  assert.strictEqual(searchRes.items.length, 1);
  assert.strictEqual(searchRes.items[0].id, bob.id);

  // 10. Custom fields schema + validation (TEXT, NUMBER, DATE, BOOLEAN, DROPDOWN, required)
  assert.throws(
    () =>
      createCustomFieldSchema.parse({
        name: 'Tier',
        key: 'tier',
        fieldType: 'DROPDOWN',
      }),
  );
  const planField = await customFields.createCustomField(ORG_A, {
    name: 'Plan',
    key: 'plan_tier',
    fieldType: 'DROPDOWN',
    options: ['free', 'pro'],
    isRequired: true,
  });
  assert.strictEqual(planField.fieldType, 'DROPDOWN');
  assert.throws(
    () => validateCustomFieldsAgainstDefinitions({}, [planField], { enforceRequired: true }),
    BadRequestException,
  );
  assert.throws(
    () =>
      validateCustomFieldsAgainstDefinitions(
        { plan_tier: 'invalid' },
        [planField],
        { enforceRequired: true },
      ),
    BadRequestException,
  );
  const validCf = validateCustomFieldsAgainstDefinitions(
    { plan_tier: 'pro' },
    [planField],
    { enforceRequired: true },
  );
  assert.deepStrictEqual(validCf, { plan_tier: 'pro' });

  // 11. Cross-tenant isolation (all return 404)
  await assert.rejects(() => contacts.getContactById(ORG_B, bob.id), NotFoundException);
  await assert.rejects(() => contacts.updateContact(ORG_B, bob.id, { company: 'Hack' }), NotFoundException);
  await assert.rejects(() => contacts.deleteContact(ORG_B, bob.id), NotFoundException);
  await assert.rejects(() => lists.getContactListById(ORG_B, listA.id), NotFoundException);
  await assert.rejects(
    () => lists.assignContactsToList(ORG_A, listA.id, { contactId: aliceB.id }),
    NotFoundException,
  );
  await assert.rejects(
    () => contacts.assignTagsToContact(ORG_B, bob.id, { tagId: vipTag.id }),
    NotFoundException,
  );
  await assert.rejects(() => tags.deleteTag(ORG_B, vipTag.id), NotFoundException);
  await assert.rejects(() => customFields.deleteCustomField(ORG_B, planField.id), NotFoundException);

  // 12. Remove list membership & tag assignment
  await lists.removeContactFromList(ORG_A, listA.id, bob.id);
  await contacts.removeTagFromContact(ORG_A, bob.id, vipTag.id);
  assert.strictEqual(state.listMembers.filter((m) => m.contactId === bob.id).length, 0);
  assert.strictEqual(state.contactTags.filter((t) => t.contactId === bob.id).length, 0);

  // 13. RBAC permission enforcement across roles
  assert.strictEqual(checkPermission(ContactsController, 'listContacts', VIEWER_PERMISSIONS), true);
  assert.throws(() => checkPermission(ContactsController, 'createContact', VIEWER_PERMISSIONS), ForbiddenException);
  assert.strictEqual(checkPermission(ContactsController, 'createContact', EDITOR_PERMISSIONS), true);
  assert.throws(() => checkPermission(ContactsController, 'deleteContact', EDITOR_PERMISSIONS), ForbiddenException);
  assert.strictEqual(checkPermission(ContactsController, 'deleteContact', OWNER_PERMISSIONS), true);
  assert.strictEqual(checkPermission(ContactListsController, 'assignContacts', ADMIN_PERMISSIONS), true);
  assert.throws(() => checkPermission(ContactListsController, 'createContactList', VIEWER_PERMISSIONS), ForbiddenException);
  assert.strictEqual(checkPermission(TagsController, 'createTag', EDITOR_PERMISSIONS), true);
  assert.throws(() => checkPermission(TagsController, 'createTag', VIEWER_PERMISSIONS), ForbiddenException);
  assert.strictEqual(checkPermission(CustomFieldsController, 'createCustomField', ADMIN_PERMISSIONS), true);
  assert.throws(() => checkPermission(CustomFieldsController, 'createCustomField', EDITOR_PERMISSIONS), ForbiddenException);

  // 14. Ensure NONE of the Phase 8A controllers bypass global JwtAuthGuard (@Public)
  const reflector = new Reflector();
  for (const Ctrl of [ContactsController, ContactListsController, TagsController, CustomFieldsController]) {
    assert.strictEqual(Boolean(reflector.get(IS_PUBLIC_KEY, Ctrl)), false);
  }

  console.log('CONTACTS_FOUNDATION_TESTS_PASSED (14/14)');
}

run().catch((err) => {
  console.error('CONTACTS_FOUNDATION_TEST_FAILED:', err.message || err);
  process.exit(1);
});
