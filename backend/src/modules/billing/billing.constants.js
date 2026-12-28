export const USAGE_METRICS = Object.freeze({
  ACTIVE_CONTACTS: 'ACTIVE_CONTACTS',
  EMAILS_SENT: 'EMAILS_SENT',
  CAMPAIGN_SENDS: 'CAMPAIGN_SENDS',
  TEAM_MEMBERS: 'TEAM_MEMBERS',
  API_REQUESTS: 'API_REQUESTS',
  EMAIL_TEMPLATES: 'EMAIL_TEMPLATES',
  FORMS: 'FORMS',
  LANDING_PAGES: 'LANDING_PAGES',
  STORAGE_BYTES: 'STORAGE_BYTES',
});

export const ENTITLEMENT_KEYS = Object.freeze({
  ACTIVE_CONTACTS: 'active_contacts',
  EMAILS_SENT: 'emails_sent',
  CAMPAIGN_SENDS: 'campaign_sends',
  TEAM_MEMBERS: 'team_members',
  API_REQUESTS: 'api_requests',
  EMAIL_TEMPLATES: 'email_templates',
  FORMS: 'forms',
  LANDING_PAGES: 'landing_pages',
  STORAGE_BYTES: 'storage_bytes',
});

export const METRIC_TO_FEATURE_KEY = Object.freeze({
  [USAGE_METRICS.ACTIVE_CONTACTS]: ENTITLEMENT_KEYS.ACTIVE_CONTACTS,
  [USAGE_METRICS.EMAILS_SENT]: ENTITLEMENT_KEYS.EMAILS_SENT,
  [USAGE_METRICS.CAMPAIGN_SENDS]: ENTITLEMENT_KEYS.CAMPAIGN_SENDS,
  [USAGE_METRICS.TEAM_MEMBERS]: ENTITLEMENT_KEYS.TEAM_MEMBERS,
  [USAGE_METRICS.API_REQUESTS]: ENTITLEMENT_KEYS.API_REQUESTS,
  [USAGE_METRICS.EMAIL_TEMPLATES]: ENTITLEMENT_KEYS.EMAIL_TEMPLATES,
  [USAGE_METRICS.FORMS]: ENTITLEMENT_KEYS.FORMS,
  [USAGE_METRICS.LANDING_PAGES]: ENTITLEMENT_KEYS.LANDING_PAGES,
  [USAGE_METRICS.STORAGE_BYTES]: ENTITLEMENT_KEYS.STORAGE_BYTES,
});

export const PERIOD_METRICS = new Set([
  USAGE_METRICS.EMAILS_SENT,
  USAGE_METRICS.CAMPAIGN_SENDS,
  USAGE_METRICS.API_REQUESTS,
]);

export const SNAPSHOT_METRICS = new Set([
  USAGE_METRICS.ACTIVE_CONTACTS,
  USAGE_METRICS.TEAM_MEMBERS,
  USAGE_METRICS.EMAIL_TEMPLATES,
  USAGE_METRICS.FORMS,
  USAGE_METRICS.LANDING_PAGES,
  USAGE_METRICS.STORAGE_BYTES,
]);

export const PLAN_CODES = Object.freeze({
  FREE: 'FREE',
  STARTER: 'STARTER',
  GROWTH: 'GROWTH',
  ENTERPRISE: 'ENTERPRISE',
});

export const SUPPORTED_CURRENCIES = Object.freeze(['USD', 'INR', 'EUR', 'GBP']);

export const DEFAULT_TRIAL_DAYS = 14;
export const DEFAULT_GRACE_PERIOD_DAYS = 7;

export const CURRENCY_MINOR_UNITS = Object.freeze({
  USD: 2,
  INR: 2,
  EUR: 2,
  GBP: 2,
});

/**
 * Computes tax in integer minor units from subtotalMinor and taxRateBasisPoints
 * (e.g. 1800 bps = 18.00%). Never persists or returns floating-point money values.
 */
export function calculateInvoiceTotals({
  lines = [],
  taxRateBasisPoints = 0,
}) {
  if (!Number.isInteger(taxRateBasisPoints) || taxRateBasisPoints < 0 || taxRateBasisPoints > 10000) {
    throw new Error('taxRateBasisPoints must be an integer between 0 and 10000.');
  }

  let subtotalMinor = 0;
  const computedLines = lines.map((line, index) => {
    const qty = Number(line.quantity);
    const unit = Number(line.unitAmountMinor);
    if (!Number.isInteger(qty) || qty <= 0) {
      throw new Error('Invoice line quantity must be a positive integer.');
    }
    if (!Number.isInteger(unit) || unit < 0) {
      throw new Error('Invoice line unitAmountMinor must be a non-negative integer.');
    }
    const totalMinor = qty * unit;
    if (!Number.isSafeInteger(totalMinor)) {
      throw new Error('Invoice line total exceeds safe integer range.');
    }
    subtotalMinor += totalMinor;
    return {
      description: String(line.description || '').slice(0, 255),
      quantity: qty,
      unitAmountMinor: unit,
      totalMinor,
      sortOrder: line.sortOrder ?? index,
    };
  });

  // Integer rounding: (subtotal * bps + 5000) / 10000
  const taxMinor =
    taxRateBasisPoints === 0
      ? 0
      : Math.floor((subtotalMinor * taxRateBasisPoints + 5000) / 10000);
  const totalMinor = subtotalMinor + taxMinor;

  return {
    lines: computedLines,
    subtotalMinor,
    taxMinor,
    totalMinor,
    taxRateBasisPoints,
  };
}

/**
 * Computes UTC period boundaries `[periodStart, periodEnd)` for a given billing interval.
 */
export function computeUtcPeriodBounds(referenceDate = new Date(), billingInterval = 'MONTHLY') {
  const ref = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const y = ref.getUTCFullYear();
  const m = ref.getUTCMonth();

  if (billingInterval === 'ANNUAL') {
    return {
      periodStart: new Date(Date.UTC(y, 0, 1, 0, 0, 0, 0)),
      periodEnd: new Date(Date.UTC(y + 1, 0, 1, 0, 0, 0, 0)),
    };
  }

  return {
    periodStart: new Date(Date.UTC(y, m, 1, 0, 0, 0, 0)),
    periodEnd: new Date(Date.UTC(y, m + 1, 1, 0, 0, 0, 0)),
  };
}

/**
 * Adds a billing interval (1 month or 1 year) in UTC cleanly.
 */
export function addBillingIntervalUtc(startDate = new Date(), billingInterval = 'MONTHLY') {
  const d = startDate instanceof Date ? new Date(startDate.getTime()) : new Date(startDate);
  if (billingInterval === 'ANNUAL') {
    d.setUTCFullYear(d.getUTCFullYear() + 1);
    return d;
  }
  d.setUTCMonth(d.getUTCMonth() + 1);
  return d;
}

export function bigIntToSafeNumberOrNull(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'bigint') {
    return value <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(value) : value.toString();
  }
  return Number(value);
}

export function formatMoneyDisplay(amountMinor, currency = 'USD') {
  const code = String(currency || 'USD').toUpperCase();
  const decimals = CURRENCY_MINOR_UNITS[code] ?? 2;
  const divisor = 10 ** decimals;
  const num = Number(amountMinor || 0) / divisor;
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: code,
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(num);
  } catch {
    return `${code} ${(num).toFixed(decimals)}`;
  }
}
