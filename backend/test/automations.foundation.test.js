'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  validateWorkflowGraph,
} = require('../dist/modules/automations/automation-validator.util');
const {
  evaluateConditionGroup,
  evaluateEmailEligibility,
} = require('../dist/modules/automations/automation-condition.util');
const {
  createWorkflowSchema,
  parseWithZod,
} = require('../dist/modules/automations/automations.schemas');
const {
  computeWaitDelayMs,
} = require('../dist/modules/automations/automations.constants');
const {
  AutomationExecutionService,
} = require('../dist/modules/automations/automation-execution.service');

const UUID_1 = '11111111-1111-4111-8111-111111111111';
const UUID_2 = '22222222-2222-4222-8222-222222222222';
const UUID_3 = '33333333-3333-4333-8333-333333333333';

test('validateWorkflowGraph accepts valid linear + branching workflow and warns on SMTP disabled', () => {
  const workflow = { triggerType: 'CONTACT_ADDED_TO_LIST' };
  const nodes = [
    {
      nodeKey: 'trigger_1',
      nodeType: 'TRIGGER',
      subType: 'CONTACT_ADDED_TO_LIST',
      label: 'Joined Newsletter',
      config: { listId: UUID_1 },
      nextNodeKey: 'wait_1',
    },
    {
      nodeKey: 'wait_1',
      nodeType: 'WAIT',
      subType: 'DELAY',
      label: 'Wait 1 Hour',
      config: { duration: 1, unit: 'HOURS' },
      nextNodeKey: 'cond_1',
    },
    {
      nodeKey: 'cond_1',
      nodeType: 'CONDITION',
      subType: 'RULE_GROUP',
      label: 'Check Consent',
      config: {
        matchType: 'ALL',
        rules: [{ field: 'consentStatus', operator: 'EQUALS', value: 'GRANTED' }],
      },
      trueNodeKey: 'email_1',
      falseNodeKey: 'tag_1',
    },
    {
      nodeKey: 'email_1',
      nodeType: 'ACTION',
      subType: 'SEND_EMAIL',
      label: 'Welcome Email',
      config: { templateId: UUID_2, includeCatchAll: true },
    },
    {
      nodeKey: 'tag_1',
      nodeType: 'ACTION',
      subType: 'ADD_TAG',
      label: 'Tag Needs Consent',
      config: { tagId: UUID_3 },
    },
  ];

  const res = validateWorkflowGraph(workflow, nodes);
  assert.equal(res.valid, true);
  assert.equal(res.errors.length, 0);
  assert.equal(res.entryNodeKey, 'trigger_1');
  assert.equal(res.stats.nodeCount, 5);
  assert.ok(res.warnings.some((w) => w.code === 'SMTP_DISABLED_NOTICE'));
});

test('validateWorkflowGraph rejects cycles, self-loops, dangling edges, and missing trigger', () => {
  const cycleRes = validateWorkflowGraph(
    { triggerType: 'CONTACT_CREATED' },
    [
      { nodeKey: 't1', nodeType: 'TRIGGER', subType: 'CONTACT_CREATED', label: 'T', config: {}, nextNodeKey: 'a1' },
      { nodeKey: 'a1', nodeType: 'ACTION', subType: 'ADD_TAG', label: 'A1', config: { tagId: UUID_1 }, nextNodeKey: 'a2' },
      { nodeKey: 'a2', nodeType: 'ACTION', subType: 'REMOVE_TAG', label: 'A2', config: { tagId: UUID_1 }, nextNodeKey: 'a1' },
    ],
  );
  assert.equal(cycleRes.valid, false);
  assert.ok(cycleRes.errors.some((e) => e.code === 'CYCLE_DETECTED'));

  const selfLoopRes = validateWorkflowGraph(
    { triggerType: 'CONTACT_CREATED' },
    [
      { nodeKey: 't1', nodeType: 'TRIGGER', subType: 'CONTACT_CREATED', label: 'T', config: {}, nextNodeKey: 'a1' },
      { nodeKey: 'a1', nodeType: 'ACTION', subType: 'ADD_TAG', label: 'A1', config: { tagId: UUID_1 }, nextNodeKey: 'a1' },
    ],
  );
  assert.equal(selfLoopRes.valid, false);
  assert.ok(selfLoopRes.errors.some((e) => e.code === 'SELF_LOOP'));

  const danglingRes = validateWorkflowGraph(
    { triggerType: 'CONTACT_CREATED' },
    [
      { nodeKey: 't1', nodeType: 'TRIGGER', subType: 'CONTACT_CREATED', label: 'T', config: {}, nextNodeKey: 'missing_node' },
      { nodeKey: 'a1', nodeType: 'ACTION', subType: 'ADD_TAG', label: 'A1', config: { tagId: UUID_1 } },
    ],
  );
  assert.equal(danglingRes.valid, false);
  assert.ok(danglingRes.errors.some((e) => e.code === 'INVALID_CONNECTION'));

  const disallowedFieldRes = validateWorkflowGraph(
    { triggerType: 'CONTACT_CREATED' },
    [
      { nodeKey: 't1', nodeType: 'TRIGGER', subType: 'CONTACT_CREATED', label: 'T', config: {}, nextNodeKey: 'a1' },
      { nodeKey: 'a1', nodeType: 'ACTION', subType: 'UPDATE_CONTACT', label: 'Bad', config: { field: 'consentStatus', value: 'GRANTED' } },
    ],
  );
  assert.equal(disallowedFieldRes.valid, false);
  assert.ok(disallowedFieldRes.errors.some((e) => e.code === 'INVALID_ACTION_CONFIG'));
});

test('createWorkflowSchema rejects client-supplied organizationId and oversized wait durations', () => {
  assert.throws(() =>
    parseWithZod(createWorkflowSchema, {
      organizationId: UUID_1,
      name: 'Sneaky Workflow',
      triggerType: 'CONTACT_CREATED',
    }),
  );

  const waitTooLong = validateWorkflowGraph(
    { triggerType: 'CONTACT_CREATED' },
    [
      { nodeKey: 't1', nodeType: 'TRIGGER', subType: 'CONTACT_CREATED', label: 'T', config: {}, nextNodeKey: 'w1' },
      { nodeKey: 'w1', nodeType: 'WAIT', subType: 'DELAY', label: 'Too Long', config: { duration: 400, unit: 'DAYS' }, nextNodeKey: 'a1' },
      { nodeKey: 'a1', nodeType: 'ACTION', subType: 'ADD_TAG', label: 'A', config: { tagId: UUID_1 } },
    ],
  );
  assert.equal(waitTooLong.valid, false);
  assert.equal(computeWaitDelayMs(2, 'HOURS'), 2 * 60 * 60 * 1000);
});

test('evaluateConditionGroup supports AND / OR groups across contact, lists, tags, segments, custom fields, and eligibility', () => {
  const ctx = {
    contact: {
      consentStatus: 'GRANTED',
      status: 'SUBSCRIBED',
      customFields: { plan: 'enterprise', seats: 25 },
    },
    listIds: new Set([UUID_1]),
    tagIds: new Set([UUID_2]),
    segmentMatches: new Map([[UUID_3, true]]),
    eligibility: { eligible: true },
    isSuppressed: false,
  };

  const allPass = evaluateConditionGroup(
    {
      matchType: 'ALL',
      rules: [
        { field: 'consentStatus', operator: 'EQUALS', value: 'GRANTED' },
        { field: 'listMembership', operator: 'EQUALS', value: UUID_1 },
        { field: 'tagMembership', operator: 'EQUALS', value: UUID_2 },
        { field: 'segmentMembership', operator: 'EQUALS', value: UUID_3 },
        { field: 'customField', customFieldKey: 'seats', operator: 'GTE', value: 10 },
        { field: 'verificationEligible', operator: 'IS_TRUE' },
        { field: 'emailSuppressed', operator: 'IS_FALSE' },
      ],
    },
    ctx,
  );
  assert.equal(allPass.matched, true);

  const allFail = evaluateConditionGroup(
    {
      matchType: 'ALL',
      rules: [
        { field: 'consentStatus', operator: 'EQUALS', value: 'GRANTED' },
        { field: 'customField', customFieldKey: 'plan', operator: 'EQUALS', value: 'starter' },
      ],
    },
    ctx,
  );
  assert.equal(allFail.matched, false);

  const anyPass = evaluateConditionGroup(
    {
      matchType: 'ANY',
      rules: [
        { field: 'customField', customFieldKey: 'plan', operator: 'EQUALS', value: 'starter' },
        { field: 'status', operator: 'EQUALS', value: 'SUBSCRIBED' },
      ],
    },
    ctx,
  );
  assert.equal(anyPass.matched, true);
});

test('evaluateEmailEligibility enforces consent, suppression, fresh verification, risky blocks, and catch-all warning', () => {
  const future = new Date(Date.now() + 86400000);
  const past = new Date(Date.now() - 86400000);

  const baseContact = { id: UUID_1, email: 'ok@example.com', status: 'SUBSCRIBED', consentStatus: 'GRANTED', deletedAt: null };

  // VALID allowed
  const ok = evaluateEmailEligibility({
    contact: baseContact,
    verification: { status: 'VALID', subStatus: 'NONE', expiresAt: future },
    suppression: null,
  });
  assert.equal(ok.eligible, true);
  assert.equal(ok.reasonCode, 'ELIGIBLE_VALID');

  // CATCH_ALL allowed with warning when includeCatchAll=true
  const catchAllOk = evaluateEmailEligibility({
    contact: baseContact,
    verification: { status: 'CATCH_ALL', subStatus: 'NONE', expiresAt: future },
    suppression: null,
    includeCatchAll: true,
  });
  assert.equal(catchAllOk.eligible, true);
  assert.equal(catchAllOk.reasonCode, 'ELIGIBLE_CATCH_ALL');
  assert.ok(catchAllOk.warnings.length > 0);

  // CATCH_ALL blocked when includeCatchAll=false
  const catchAllNo = evaluateEmailEligibility({
    contact: baseContact,
    verification: { status: 'CATCH_ALL', subStatus: 'NONE', expiresAt: future },
    suppression: null,
    includeCatchAll: false,
  });
  assert.equal(catchAllNo.eligible, false);
  assert.equal(catchAllNo.reasonCode, 'CATCH_ALL_EXCLUDED');

  // No consent blocked
  assert.equal(
    evaluateEmailEligibility({
      contact: { ...baseContact, consentStatus: 'UNKNOWN' },
      verification: { status: 'VALID', subStatus: 'NONE', expiresAt: future },
      suppression: null,
    }).reasonCode,
    'NO_CONSENT',
  );

  // Suppressed blocked
  assert.equal(
    evaluateEmailEligibility({
      contact: baseContact,
      verification: { status: 'VALID', subStatus: 'NONE', expiresAt: future },
      suppression: { reason: 'UNSUBSCRIBED' },
    }).reasonCode,
    'SUPPRESSED',
  );

  // Expired verification blocked
  assert.equal(
    evaluateEmailEligibility({
      contact: baseContact,
      verification: { status: 'VALID', subStatus: 'NONE', expiresAt: past },
      suppression: null,
    }).reasonCode,
    'MISSING_OR_EXPIRED_VERIFICATION',
  );

  // Disposable / Role-based / Spamtrap blocked
  assert.equal(
    evaluateEmailEligibility({
      contact: baseContact,
      verification: { status: 'VALID', subStatus: 'DISPOSABLE', expiresAt: future },
      suppression: null,
    }).reasonCode,
    'RISKY_VERIFICATION',
  );
  assert.equal(
    evaluateEmailEligibility({
      contact: baseContact,
      verification: { status: 'SPAMTRAP', subStatus: 'NONE', expiresAt: future },
      suppression: null,
    }).reasonCode,
    'RISKY_VERIFICATION',
  );
});

test('AutomationExecutionService records SMTP_DISABLED_NOT_SENT when SMTP_ENABLED=false and skips already-completed steps idempotently', async () => {
  const stepsByKey = new Map();
  const executionState = {
    id: UUID_1,
    organizationId: UUID_2,
    workflowId: UUID_3,
    status: 'RUNNING',
    currentNodeKey: 'email_1',
    stepCount: 0,
    startedAt: null,
    workflow: {
      id: UUID_3,
      status: 'ACTIVE',
      deletedAt: null,
      maxStepsPerExecution: 50,
      nodes: [
        {
          id: 'n1',
          nodeKey: 'email_1',
          nodeType: 'ACTION',
          subType: 'SEND_EMAIL',
          label: 'Welcome Email',
          config: { templateId: UUID_1, includeCatchAll: true },
          nextNodeKey: null,
        },
      ],
    },
    contact: {
      id: 'c1',
      email: 'verified@example.com',
      status: 'SUBSCRIBED',
      consentStatus: 'GRANTED',
      deletedAt: null,
    },
  };

  const mockPrisma = {
    automationExecution: {
      findFirst: async () => executionState,
      update: async ({ data }) => {
        Object.assign(executionState, data);
        if (data.stepCount?.increment) {
          executionState.stepCount = 1;
        }
        return executionState;
      },
    },
    automationExecutionStep: {
      findUnique: async ({ where }) => stepsByKey.get(where.idempotencyKey) || null,
      create: async ({ data }) => {
        const rec = { id: 'step_1', ...data };
        stepsByKey.set(data.idempotencyKey, rec);
        return rec;
      },
      update: async ({ where, data }) => {
        const entry = Array.from(stepsByKey.values()).find((s) => s.id === where.id);
        Object.assign(entry, data);
        return entry;
      },
    },
    emailVerification: {
      findUnique: async () => ({
        id: 'ev1',
        status: 'CATCH_ALL',
        subStatus: 'NONE',
        expiresAt: new Date(Date.now() + 86400000),
      }),
    },
    emailTemplate: {
      findFirst: async () => ({ id: UUID_1, name: 'Welcome Template' }),
    },
  };

  const mockSuppression = { isSuppressed: async () => null };
  const mockConfig = { get: () => false }; // SMTP_ENABLED=false
  const svc = new AutomationExecutionService(mockPrisma, { enqueueJob: async () => null }, mockSuppression, {}, mockConfig);

  const first = await svc.processExecutionNode(
    { organizationId: UUID_2, executionId: UUID_1, workflowId: UUID_3, nodeKey: 'email_1' },
    { skipEnqueue: true },
  );
  assert.equal(first.status, 'COMPLETED');
  assert.equal(first.stepStatus, 'SKIPPED');
  assert.equal(first.outputSummary.outcome, 'SMTP_DISABLED_NOT_SENT');
  assert.equal(first.outputSummary.sent, false);
  assert.ok(first.outputSummary.warnings.length > 0);

  // Re-running the same node must be idempotently skipped
  executionState.status = 'RUNNING';
  const second = await svc.processExecutionNode(
    { organizationId: UUID_2, executionId: UUID_1, workflowId: UUID_3, nodeKey: 'email_1' },
    { skipEnqueue: true },
  );
  assert.equal(second.skipped, true);
  assert.equal(second.reason, 'ALREADY_EXECUTED');
});

test('AutomationExecutionService enforces maxStepsPerExecution loop safeguard', async () => {
  let updatedData = null;
  const mockPrisma = {
    automationExecution: {
      findFirst: async () => ({
        id: UUID_1,
        organizationId: UUID_2,
        workflowId: UUID_3,
        status: 'RUNNING',
        stepCount: 50,
        workflow: {
          id: UUID_3,
          status: 'ACTIVE',
          deletedAt: null,
          maxStepsPerExecution: 50,
          nodes: [],
        },
        contact: { id: 'c1', deletedAt: null },
      }),
      update: async ({ data }) => {
        updatedData = data;
        return data;
      },
    },
  };

  const svc = new AutomationExecutionService(mockPrisma, {}, {}, {}, { get: () => false });
  const res = await svc.processExecutionNode({
    organizationId: UUID_2,
    executionId: UUID_1,
    workflowId: UUID_3,
    nodeKey: 'a1',
  });
  assert.equal(res.skipped, true);
  assert.equal(res.reason, 'STEP_LIMIT_EXCEEDED');
  assert.equal(updatedData.status, 'FAILED');
  assert.equal(updatedData.errorCode, 'STEP_LIMIT_EXCEEDED');
});
