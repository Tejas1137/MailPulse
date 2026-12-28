import crypto from 'crypto';

/**
 * Computes a deterministic SHA-256 hash and bucket [0..99] for `(experimentId, contactId)`.
 * Guarantees retries and re-runs always map the same contact to the same variant.
 */
export function computeDeterministicBucket(experimentId, contactId) {
  const hash = crypto
    .createHash('sha256')
    .update(`${experimentId}:${contactId}`)
    .digest('hex');
  const bucket = parseInt(hash.slice(0, 8), 16) % 100;
  return { hash, bucket };
}

/**
 * Assigns a contact deterministically across variants whose `trafficPercent` sums to 100.
 * Sorts variants deterministically by `isControl DESC, name ASC` before cumulative bucketing.
 */
export function allocateContactToVariant(experimentId, contactId, variants = []) {
  if (!Array.isArray(variants) || variants.length === 0) {
    throw new Error('At least one variant is required for allocation.');
  }

  const ordered = [...variants].sort((a, b) => {
    if (Boolean(a.isControl) !== Boolean(b.isControl)) {
      return a.isControl ? -1 : 1;
    }
    return String(a.name || '').localeCompare(String(b.name || ''));
  });

  const { hash, bucket } = computeDeterministicBucket(experimentId, contactId);
  let cumulative = 0;
  for (const variant of ordered) {
    cumulative += Number(variant.trafficPercent || 0);
    if (bucket < cumulative) {
      return { variant, allocationHash: hash, bucket };
    }
  }
  return { variant: ordered[ordered.length - 1], allocationHash: hash, bucket };
}

/**
 * Reads the configured numeric metric value for a variant (null when denominator is 0).
 */
export function getVariantMetricValue(variantStats, winningMetric) {
  if (!variantStats) return null;
  if (winningMetric === 'DELIVERY_RATE') return variantStats.deliveryRate;
  if (winningMetric === 'TRACKED_OPEN_RATE') return variantStats.trackedOpenRate;
  return variantStats.uniqueClickRate;
}

/**
 * Evaluates whether a rule-based winner can safely be selected from real results.
 * Never guesses when sample size, observation period, or real event data is insufficient.
 */
export function evaluateRuleBasedWinner({
  experiment,
  variantResults = [],
  now = new Date(),
}) {
  const minSample = Number(experiment.minSampleSize || 50);
  const minHours = Number(experiment.minObservationHours || 24);
  const metric = experiment.winningMetric || 'UNIQUE_CLICK_RATE';

  if (!experiment.startedAt) {
    return {
      canSelect: false,
      reasonCode: 'NOT_STARTED',
      message: 'Not enough data: experiment has not been started yet.',
      winner: null,
    };
  }

  const elapsedHours = (now.getTime() - new Date(experiment.startedAt).getTime()) / (1000 * 60 * 60);
  if (elapsedHours < minHours) {
    return {
      canSelect: false,
      reasonCode: 'OBSERVATION_PERIOD_INCOMPLETE',
      message: `Not enough data: observation period requires ${minHours}h (${elapsedHours.toFixed(1)}h elapsed).`,
      winner: null,
    };
  }

  if (variantResults.length < 2) {
    return {
      canSelect: false,
      reasonCode: 'INSUFFICIENT_VARIANTS',
      message: 'Not enough data: at least two variants are required.',
      winner: null,
    };
  }

  // Check denominator sample size per variant (sent for DELIVERY_RATE, delivered otherwise).
  for (const v of variantResults) {
    const sample = metric === 'DELIVERY_RATE' ? Number(v.sent || 0) : Number(v.delivered || 0);
    if (sample < minSample) {
      return {
        canSelect: false,
        reasonCode: 'INSUFFICIENT_SAMPLE_SIZE',
        message: `Not enough data: variant "${v.name}" has ${sample} ${metric === 'DELIVERY_RATE' ? 'sent' : 'delivered'} event(s), below minimum sample size of ${minSample}.`,
        winner: null,
      };
    }
  }

  const scored = variantResults
    .map((v) => ({ variant: v, value: getVariantMetricValue(v, metric) }))
    .filter((entry) => entry.value !== null && Number.isFinite(entry.value));

  if (scored.length < 2) {
    return {
      canSelect: false,
      reasonCode: 'NO_METRIC_DATA',
      message: 'Not enough data: required delivery/engagement metrics are unavailable.',
      winner: null,
    };
  }

  scored.sort((a, b) => b.value - a.value);
  const top = scored[0];
  const runnerUp = scored[1];

  if (top.value === 0) {
    return {
      canSelect: false,
      reasonCode: 'ZERO_PERFORMANCE_DATA',
      message: 'Not enough data: no non-zero tracked events recorded for the selected metric.',
      winner: null,
    };
  }

  if (top.value === runnerUp.value) {
    return {
      canSelect: false,
      reasonCode: 'TIE_NO_CLEAR_WINNER',
      message: `Not enough data to distinguish a winner: top variants are tied at ${top.value}%.`,
      winner: null,
    };
  }

  return {
    canSelect: true,
    reasonCode: 'WINNER_IDENTIFIED',
    message: `Variant "${top.variant.name}" leads with ${top.value}% (${metric}).`,
    winner: {
      variantId: top.variant.id,
      variantName: top.variant.name,
      metricValue: top.value,
      metric,
    },
  };
}
