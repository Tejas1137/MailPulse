const MIN_SAMPLE_FOR_RECOMMENDATIONS = 20;

/**
 * Generates evidence-based campaign optimization recommendations from REAL Phase 10C analytics.
 * Strictly separates `observation` from `recommendation`, never uses fabricated data,
 * and never guarantees inbox placement or delivery improvements.
 */
export function buildCampaignOptimizations({ analyticsSummary, variantResults = [] }) {
  const s = analyticsSummary || {};
  const sent = Number(s.sent || 0);
  const delivered = Number(s.delivered || 0);
  const hardBounces = Number(s.hardBounces || 0);
  const softBounces = Number(s.softBounces || 0);
  const complaints = Number(s.complaints || 0);
  const unsubscribes = Number(s.unsubscribes || 0);
  const trackedOpenRate = s.trackedOpenRate;
  const trackedClickRate = s.trackedClickRate;

  if (sent < MIN_SAMPLE_FOR_RECOMMENDATIONS) {
    return {
      sufficientData: false,
      minimumSampleSize: MIN_SAMPLE_FOR_RECOMMENDATIONS,
      message: `Not enough data to generate recommendations (requires at least ${MIN_SAMPLE_FOR_RECOMMENDATIONS} sent emails; currently ${sent}).`,
      items: [],
    };
  }

  const items = [];

  const hardBounceRate = (hardBounces / sent) * 100;
  if (hardBounceRate >= 2) {
    items.push({
      key: 'high_hard_bounce',
      severity: 'high',
      category: 'Deliverability Hygiene',
      observation: `Hard bounce rate is ${hardBounceRate.toFixed(2)}% (${hardBounces} of ${sent} sent).`,
      recommendation:
        'Review recent contact import sources and re-verify older addresses before future sends. Do not retry hard-bounced addresses.',
    });
  }

  const softBounceRate = (softBounces / sent) * 100;
  if (softBounceRate >= 5) {
    items.push({
      key: 'repeated_soft_bounces',
      severity: 'medium',
      category: 'Sending Throttling',
      observation: `Soft bounce rate is ${softBounceRate.toFixed(2)}% (${softBounces} of ${sent} sent).`,
      recommendation:
        'Consider lowering per-domain sending limits and checking recipient server deferral logs. Repeated soft bounces are suppressed separately as SOFT_BOUNCE_THRESHOLD.',
    });
  }

  const complaintRate = (complaints / sent) * 100;
  if (complaintRate >= 0.1) {
    items.push({
      key: 'high_complaint_rate',
      severity: 'high',
      category: 'Consent & Compliance',
      observation: `Complaint rate is ${complaintRate.toFixed(2)}% (${complaints} of ${sent} sent).`,
      recommendation:
        'Audit marketing consent sources, confirm clear sender identity, and ensure the unsubscribe link is prominent. Complained recipients are automatically suppressed.',
    });
  }

  const unsubRate = delivered > 0 ? (unsubscribes / delivered) * 100 : 0;
  if (delivered >= MIN_SAMPLE_FOR_RECOMMENDATIONS && unsubRate >= 1) {
    items.push({
      key: 'high_unsubscribe_rate',
      severity: 'medium',
      category: 'Audience Fit',
      observation: `Unsubscribe rate is ${unsubRate.toFixed(2)}% (${unsubscribes} of ${delivered} delivered).`,
      recommendation:
        'Consider tightening audience segments and testing sending frequency or content relevance.',
    });
  }

  if (delivered >= MIN_SAMPLE_FOR_RECOMMENDATIONS && trackedOpenRate !== null && trackedOpenRate < 12) {
    items.push({
      key: 'low_tracked_open_rate',
      severity: 'low',
      category: 'Subject & Sender Testing',
      observation: `Unique tracked open rate is ${trackedOpenRate}% across ${delivered} delivered email(s). Note: image blocking and privacy proxies affect tracked opens.`,
      recommendation:
        'Consider running a subject line or sender name A/B experiment to compare audience response across variants.',
    });
  }

  if (delivered >= MIN_SAMPLE_FOR_RECOMMENDATIONS && trackedClickRate !== null && trackedClickRate < 1) {
    items.push({
      key: 'low_tracked_click_rate',
      severity: 'low',
      category: 'Content & CTA',
      observation: `Unique tracked click rate is ${trackedClickRate}% across ${delivered} delivered email(s). Note: automated link scanners may affect click tracking.`,
      recommendation:
        'Consider testing clearer calls-to-action or layout variations using an email template A/B experiment.',
    });
  }

  // Compare variants if an experiment has sufficient delivered events across >=2 variants
  const eligibleVariants = variantResults.filter((v) => Number(v.delivered || 0) >= MIN_SAMPLE_FOR_RECOMMENDATIONS);
  if (eligibleVariants.length >= 2) {
    const byClick = [...eligibleVariants]
      .filter((v) => v.uniqueClickRate !== null)
      .sort((a, b) => b.uniqueClickRate - a.uniqueClickRate);
    if (byClick.length >= 2) {
      const diff = Number((byClick[0].uniqueClickRate - byClick[byClick.length - 1].uniqueClickRate).toFixed(2));
      if (diff >= 1) {
        items.push({
          key: 'variant_click_difference',
          severity: 'info',
          category: 'A/B Experiment',
          observation: `Variant "${byClick[0].name}" has a ${diff}% higher unique tracked click rate than "${byClick[byClick.length - 1].name}".`,
          recommendation:
            'Review sample size and observation period carefully before selecting a winning variant. Differences alone do not guarantee future inbox performance.',
        });
      }
    }
  }

  return {
    sufficientData: true,
    minimumSampleSize: MIN_SAMPLE_FOR_RECOMMENDATIONS,
    message:
      items.length === 0
        ? 'No optimization alerts triggered for the current real metrics.'
        : `${items.length} evidence-based observation(s) generated from real campaign analytics.`,
    items,
  };
}
