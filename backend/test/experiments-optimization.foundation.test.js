'use strict';

const assert = require('assert');
const {
  createExperimentSchema,
} = require('../dist/modules/campaigns/experiments.schemas');
const {
  allocateContactToVariant,
  evaluateRuleBasedWinner,
} = require('../dist/modules/campaigns/experiment-allocation.util');
const {
  buildCampaignOptimizations,
} = require('../dist/modules/campaigns/campaign-optimization.util');

async function run() {
  // 1. Schema validation: traffic sum must equal 100%, unique names, no org spoofing
  assert.strictEqual(
    createExperimentSchema.safeParse({
      name: 'Invalid Split',
      testType: 'SUBJECT_LINE',
      variants: [
        { name: 'A', trafficPercent: 60, subject: 'Hi' },
        { name: 'B', trafficPercent: 60, subject: 'Hey' },
      ],
    }).success,
    false,
  );
  assert.strictEqual(
    createExperimentSchema.safeParse({
      name: 'Dup Names',
      testType: 'SUBJECT_LINE',
      variants: [
        { name: 'Variant A', trafficPercent: 50, subject: 'Hi' },
        { name: 'variant a', trafficPercent: 50, subject: 'Hey' },
      ],
    }).success,
    false,
  );
  assert.strictEqual(
    createExperimentSchema.safeParse({
      name: 'Org Spoof',
      organizationId: '11111111-1111-4111-8111-111111111111',
      testType: 'SUBJECT_LINE',
      variants: [
        { name: 'A', trafficPercent: 50, subject: 'Hi' },
        { name: 'B', trafficPercent: 50, subject: 'Hey' },
      ],
    }).success,
    false,
  );
  assert.strictEqual(
    createExperimentSchema.safeParse({
      name: 'Valid Test',
      testType: 'SUBJECT_LINE',
      variants: [
        { name: 'Control', trafficPercent: 50, subject: 'Hi', isControl: true },
        { name: 'Variant B', trafficPercent: 50, subject: 'Hey' },
      ],
    }).success,
    true,
  );

  // 2. Deterministic SHA-256 allocation: identical across retries & approx 50/50
  const variants = [
    { id: 'v-a', name: 'Control', trafficPercent: 50, isControl: true },
    { id: 'v-b', name: 'Variant B', trafficPercent: 50, isControl: false },
  ];
  const r1 = allocateContactToVariant('exp-1', 'contact-42', variants);
  const r2 = allocateContactToVariant('exp-1', 'contact-42', variants);
  assert.strictEqual(r1.variant.id, r2.variant.id, 'Allocation must be deterministic across retries');
  assert.strictEqual(r1.allocationHash, r2.allocationHash);

  const counts = { 'v-a': 0, 'v-b': 0 };
  for (let i = 0; i < 400; i++) {
    counts[allocateContactToVariant('exp-1', `c-${i}`, variants).variant.id] += 1;
  }
  assert(counts['v-a'] > 120 && counts['v-b'] > 120, 'Distribution should split across both variants');

  // 3. Rule-based winner selection safety guards
  const baseExp = {
    startedAt: new Date(Date.now() - 48 * 3600 * 1000),
    minSampleSize: 50,
    minObservationHours: 24,
    winningMetric: 'UNIQUE_CLICK_RATE',
  };

  // Not started
  assert.strictEqual(
    evaluateRuleBasedWinner({ experiment: { ...baseExp, startedAt: null }, variantResults: [] }).reasonCode,
    'NOT_STARTED',
  );
  // Observation period incomplete
  assert.strictEqual(
    evaluateRuleBasedWinner({
      experiment: { ...baseExp, startedAt: new Date(Date.now() - 2 * 3600 * 1000) },
      variantResults: [
        { id: 'v-a', name: 'A', delivered: 100, uniqueClickRate: 5 },
        { id: 'v-b', name: 'B', delivered: 100, uniqueClickRate: 8 },
      ],
    }).reasonCode,
    'OBSERVATION_PERIOD_INCOMPLETE',
  );
  // Insufficient sample size
  assert.strictEqual(
    evaluateRuleBasedWinner({
      experiment: baseExp,
      variantResults: [
        { id: 'v-a', name: 'A', delivered: 10, uniqueClickRate: 5 },
        { id: 'v-b', name: 'B', delivered: 100, uniqueClickRate: 8 },
      ],
    }).reasonCode,
    'INSUFFICIENT_SAMPLE_SIZE',
  );
  // Zero data
  assert.strictEqual(
    evaluateRuleBasedWinner({
      experiment: baseExp,
      variantResults: [
        { id: 'v-a', name: 'A', delivered: 100, uniqueClickRate: 0 },
        { id: 'v-b', name: 'B', delivered: 100, uniqueClickRate: 0 },
      ],
    }).reasonCode,
    'ZERO_PERFORMANCE_DATA',
  );
  // Tie
  assert.strictEqual(
    evaluateRuleBasedWinner({
      experiment: baseExp,
      variantResults: [
        { id: 'v-a', name: 'A', delivered: 100, uniqueClickRate: 4.5 },
        { id: 'v-b', name: 'B', delivered: 100, uniqueClickRate: 4.5 },
      ],
    }).reasonCode,
    'TIE_NO_CLEAR_WINNER',
  );
  // Clear winner with sufficient sample & time
  const win = evaluateRuleBasedWinner({
    experiment: baseExp,
    variantResults: [
      { id: 'v-a', name: 'A', delivered: 100, uniqueClickRate: 3.0 },
      { id: 'v-b', name: 'B', delivered: 100, uniqueClickRate: 6.5 },
    ],
  });
  assert.strictEqual(win.canSelect, true);
  assert.strictEqual(win.winner.variantId, 'v-b');

  // 4. Optimization recommendations: insufficient data suppressed; real anomalies flagged
  const lowSample = buildCampaignOptimizations({ analyticsSummary: { sent: 5 } });
  assert.strictEqual(lowSample.sufficientData, false);
  assert.strictEqual(lowSample.items.length, 0);

  const highRisk = buildCampaignOptimizations({
    analyticsSummary: {
      sent: 200,
      delivered: 180,
      hardBounces: 10,
      softBounces: 15,
      complaints: 2,
      unsubscribes: 5,
      trackedOpenRate: 8,
      trackedClickRate: 0.5,
    },
    variantResults: [
      { name: 'A', delivered: 90, uniqueClickRate: 2.0 },
      { name: 'B', delivered: 90, uniqueClickRate: 5.5 },
    ],
  });
  assert.strictEqual(highRisk.sufficientData, true);
  const keys = highRisk.items.map((i) => i.key);
  for (const expected of [
    'high_hard_bounce',
    'repeated_soft_bounces',
    'high_complaint_rate',
    'high_unsubscribe_rate',
    'low_tracked_open_rate',
    'low_tracked_click_rate',
    'variant_click_difference',
  ]) {
    assert(keys.includes(expected), `Missing optimization insight: ${expected}`);
  }

  console.log('EXPERIMENTS_OPTIMIZATION_UNIT_TESTS_PASSED (4/4 GROUPS)');
}

run().catch((err) => {
  console.error('EXPERIMENTS_OPTIMIZATION_TEST_FAILED:', err.message || err);
  process.exit(1);
});
