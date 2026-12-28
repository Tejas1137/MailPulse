import {
  CATCH_ALL_WARNING_MESSAGE,
  REJECTED_SUB_STATUSES,
} from '../email-verifier/email-verifier.constants';
import {
  RISKY_PRIMARY_STATUSES,
  RISKY_SUB_STATUSES_NO_SUPPRESSION,
} from '../campaigns/campaigns.constants';

const RISKY_PRIMARY_SET = new Set(RISKY_PRIMARY_STATUSES);
const RISKY_SUB_SET = new Set([
  ...REJECTED_SUB_STATUSES,
  ...RISKY_SUB_STATUSES_NO_SUPPRESSION,
]);

/**
 * Mandatory server-side email eligibility & compliance gate for automation email actions.
 * NEVER trusts client flags or assumes list/tag membership grants consent.
 */
export function evaluateEmailEligibility({
  contact,
  verification,
  suppression,
  includeCatchAll = true,
  now = new Date(),
}) {
  if (!contact || contact.deletedAt) {
    return { eligible: false, reasonCode: 'CONTACT_NOT_FOUND', message: 'Contact not found or deleted.', warnings: [] };
  }
  if (contact.status === 'UNSUBSCRIBED') {
    return { eligible: false, reasonCode: 'UNSUBSCRIBED', message: 'Contact is unsubscribed.', warnings: [] };
  }
  if (contact.status === 'BOUNCED') {
    return { eligible: false, reasonCode: 'BOUNCED', message: 'Contact previously bounced.', warnings: [] };
  }
  if (contact.status === 'COMPLAINED') {
    return { eligible: false, reasonCode: 'COMPLAINED', message: 'Contact filed a spam complaint.', warnings: [] };
  }
  if (suppression) {
    return {
      eligible: false,
      reasonCode: 'SUPPRESSED',
      message: `Email is on the organization suppression list (${suppression.reason || 'suppressed'}).`,
      warnings: [],
    };
  }
  if (contact.consentStatus !== 'GRANTED') {
    return {
      eligible: false,
      reasonCode: 'NO_CONSENT',
      message: `Marketing consent is "${contact.consentStatus}" (GRANTED required).`,
      warnings: [],
    };
  }
  if (!verification || !verification.expiresAt || new Date(verification.expiresAt) <= now) {
    return {
      eligible: false,
      reasonCode: 'MISSING_OR_EXPIRED_VERIFICATION',
      message: 'A fresh email verification result is required before sending.',
      warnings: [],
    };
  }
  if (verification.subStatus === 'GLOBAL_SUPPRESSION') {
    return {
      eligible: false,
      reasonCode: 'GLOBAL_SUPPRESSION',
      message: 'Email is flagged as globally suppressed.',
      warnings: [],
    };
  }
  if (RISKY_PRIMARY_SET.has(verification.status) || RISKY_SUB_SET.has(verification.subStatus)) {
    return {
      eligible: false,
      reasonCode: 'RISKY_VERIFICATION',
      message: `Email verification blocked (${verification.status} / ${verification.subStatus}).`,
      warnings: [],
    };
  }
  if (verification.status === 'INVALID') {
    return {
      eligible: false,
      reasonCode: 'INVALID_VERIFICATION',
      message: 'Email address failed verification (INVALID).',
      warnings: [],
    };
  }
  if (verification.status === 'CATCH_ALL') {
    if (!includeCatchAll) {
      return {
        eligible: false,
        reasonCode: 'CATCH_ALL_EXCLUDED',
        message: 'Catch-all emails are excluded by this automation step configuration.',
        warnings: [CATCH_ALL_WARNING_MESSAGE],
      };
    }
    return {
      eligible: true,
      verificationStatus: 'CATCH_ALL',
      reasonCode: 'ELIGIBLE_CATCH_ALL',
      message: 'Eligible (catch-all domain with risk warning).',
      warnings: [CATCH_ALL_WARNING_MESSAGE],
    };
  }
  if (verification.status !== 'VALID') {
    return {
      eligible: false,
      reasonCode: 'UNKNOWN_VERIFICATION',
      message: `Email verification status "${verification.status}" is not eligible for sending.`,
      warnings: [],
    };
  }
  return {
    eligible: true,
    verificationStatus: 'VALID',
    reasonCode: 'ELIGIBLE_VALID',
    message: 'Eligible (verified VALID with GRANTED consent).',
    warnings: [],
  };
}

function compareScalar(actual, operator, expected) {
  switch (operator) {
    case 'EQUALS':
      return String(actual ?? '').toLowerCase() === String(expected ?? '').toLowerCase();
    case 'NOT_EQUALS':
      return String(actual ?? '').toLowerCase() !== String(expected ?? '').toLowerCase();
    case 'CONTAINS':
      return String(actual ?? '').toLowerCase().includes(String(expected ?? '').toLowerCase());
    case 'NOT_CONTAINS':
      return !String(actual ?? '').toLowerCase().includes(String(expected ?? '').toLowerCase());
    case 'EXISTS':
      return actual !== null && actual !== undefined && String(actual).trim() !== '';
    case 'NOT_EXISTS':
      return actual === null || actual === undefined || String(actual).trim() === '';
    case 'IN': {
      const list = Array.isArray(expected) ? expected : String(expected ?? '').split(',').map((s) => s.trim());
      return list.map((v) => String(v).toLowerCase()).includes(String(actual ?? '').toLowerCase());
    }
    case 'NOT_IN': {
      const list = Array.isArray(expected) ? expected : String(expected ?? '').split(',').map((s) => s.trim());
      return !list.map((v) => String(v).toLowerCase()).includes(String(actual ?? '').toLowerCase());
    }
    case 'GT':
      return Number(actual) > Number(expected);
    case 'GTE':
      return Number(actual) >= Number(expected);
    case 'LT':
      return Number(actual) < Number(expected);
    case 'LTE':
      return Number(actual) <= Number(expected);
    case 'IS_TRUE':
      return actual === true || String(actual).toLowerCase() === 'true';
    case 'IS_FALSE':
      return actual === false || String(actual).toLowerCase() === 'false';
    default:
      return false;
  }
}

/**
 * Evaluates a single condition rule using preloaded context objects.
 * Supports pure unit testing without a live database.
 */
export function evaluateConditionRule(rule, context = {}) {
  const {
    contact = {},
    listIds = new Set(),
    tagIds = new Set(),
    segmentMatches = new Map(),
    eligibility = { eligible: false },
    isSuppressed = false,
  } = context;

  switch (rule.field) {
    case 'consentStatus':
      return compareScalar(contact.consentStatus, rule.operator, rule.value);
    case 'status':
      return compareScalar(contact.status, rule.operator, rule.value);
    case 'listMembership': {
      const inList = listIds.has(String(rule.value || ''));
      if (rule.operator === 'NOT_EQUALS' || rule.operator === 'IS_FALSE' || rule.operator === 'NOT_EXISTS') {
        return !inList;
      }
      return inList;
    }
    case 'tagMembership': {
      const hasTag = tagIds.has(String(rule.value || ''));
      if (rule.operator === 'NOT_EQUALS' || rule.operator === 'IS_FALSE' || rule.operator === 'NOT_EXISTS') {
        return !hasTag;
      }
      return hasTag;
    }
    case 'segmentMembership': {
      const inSegment = Boolean(segmentMatches.get(String(rule.value || '')));
      if (rule.operator === 'NOT_EQUALS' || rule.operator === 'IS_FALSE' || rule.operator === 'NOT_EXISTS') {
        return !inSegment;
      }
      return inSegment;
    }
    case 'customField': {
      const fields = contact.customFields && typeof contact.customFields === 'object' ? contact.customFields : {};
      const val = rule.customFieldKey ? fields[rule.customFieldKey] : undefined;
      return compareScalar(val, rule.operator, rule.value);
    }
    case 'verificationEligible': {
      const ok = Boolean(eligibility.eligible);
      if (rule.operator === 'IS_FALSE' || rule.operator === 'NOT_EQUALS') return !ok;
      return ok;
    }
    case 'emailSuppressed': {
      const sup = Boolean(isSuppressed);
      if (rule.operator === 'IS_FALSE' || rule.operator === 'NOT_EQUALS') return !sup;
      return sup;
    }
    default:
      return false;
  }
}

export function evaluateConditionGroup(config = {}, context = {}) {
  const matchType = config.matchType === 'ANY' ? 'ANY' : 'ALL';
  const rules = Array.isArray(config.rules) ? config.rules : [];
  if (rules.length === 0) return { matched: false, results: [] };

  const results = rules.map((rule) => ({
    field: rule.field,
    operator: rule.operator,
    customFieldKey: rule.customFieldKey || null,
    matched: evaluateConditionRule(rule, context),
  }));

  const matched =
    matchType === 'ANY' ? results.some((r) => r.matched) : results.every((r) => r.matched);

  return { matched, matchType, results };
}
