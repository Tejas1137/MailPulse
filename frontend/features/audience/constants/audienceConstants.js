export const CONTACT_STATUS_META = {
  SUBSCRIBED: { label: 'Subscribed', color: 'success' },
  PENDING: { label: 'Pending', color: 'processing' },
  UNSUBSCRIBED: { label: 'Unsubscribed', color: 'default' },
  BOUNCED: { label: 'Bounced', color: 'error' },
  COMPLAINED: { label: 'Complained', color: 'volcano' },
};

export const CONSENT_STATUS_META = {
  GRANTED: { label: 'Granted', color: 'success' },
  UNKNOWN: { label: 'Unknown', color: 'default' },
  DENIED: { label: 'Denied', color: 'warning' },
  WITHDRAWN: { label: 'Withdrawn', color: 'error' },
};

export const CONTACT_STATUS_OPTIONS = [
  { label: 'Pending', value: 'PENDING' },
  { label: 'Subscribed', value: 'SUBSCRIBED' },
  { label: 'Unsubscribed', value: 'UNSUBSCRIBED' },
  { label: 'Bounced', value: 'BOUNCED' },
  { label: 'Complained', value: 'COMPLAINED' },
];

export const CONSENT_STATUS_OPTIONS = [
  { label: 'Unknown', value: 'UNKNOWN' },
  { label: 'Granted', value: 'GRANTED' },
  { label: 'Denied', value: 'DENIED' },
  { label: 'Withdrawn', value: 'WITHDRAWN' },
];

export const CONSENT_SOURCE_SUGGESTIONS = [
  { label: 'Signup Form', value: 'signup_form' },
  { label: 'Double Opt-In', value: 'double_opt_in' },
  { label: 'Manual Entry', value: 'manual_entry' },
  { label: 'Customer Request', value: 'customer_request' },
  { label: 'API Integration', value: 'api' },
  { label: 'Event Registration', value: 'event_registration' },
];

export const CUSTOM_FIELD_TYPE_OPTIONS = [
  { label: 'Text', value: 'TEXT', color: 'blue' },
  { label: 'Number', value: 'NUMBER', color: 'purple' },
  { label: 'Date', value: 'DATE', color: 'cyan' },
  { label: 'Boolean (Yes/No)', value: 'BOOLEAN', color: 'green' },
  { label: 'Dropdown', value: 'DROPDOWN', color: 'gold' },
];

export const CUSTOM_FIELD_TYPE_META = CUSTOM_FIELD_TYPE_OPTIONS.reduce((acc, item) => {
  acc[item.value] = item;
  return acc;
}, {});

export const TAG_COLOR_PRESETS = [
  '#4F46E5',
  '#0EA5E9',
  '#10B981',
  '#F59E0B',
  '#EF4444',
  '#EC4899',
  '#8B5CF6',
  '#64748B',
];

export const COMMON_TIMEZONE_OPTIONS = [
  { label: 'UTC', value: 'UTC' },
  { label: 'Asia/Kolkata (IST)', value: 'Asia/Kolkata' },
  { label: 'America/New_York (EST/EDT)', value: 'America/New_York' },
  { label: 'America/Chicago (CST/CDT)', value: 'America/Chicago' },
  { label: 'America/Los_Angeles (PST/PDT)', value: 'America/Los_Angeles' },
  { label: 'Europe/London (GMT/BST)', value: 'Europe/London' },
  { label: 'Europe/Berlin (CET/CEST)', value: 'Europe/Berlin' },
  { label: 'Asia/Singapore (SGT)', value: 'Asia/Singapore' },
  { label: 'Asia/Dubai (GST)', value: 'Asia/Dubai' },
  { label: 'Australia/Sydney (AEST/AEDT)', value: 'Australia/Sydney' },
];

export function extractAudiencePermissions(membership) {
  const perms = membership?.role?.permissions || {};
  return {
    canReadContacts: Boolean(perms.contacts?.read ?? perms.contacts?.view),
    canCreateContacts: Boolean(perms.contacts?.create),
    canUpdateContacts: Boolean(perms.contacts?.update),
    canDeleteContacts: Boolean(perms.contacts?.delete),
    canImportContacts: Boolean(perms.contacts?.import),
    canReadLists: Boolean(perms.contact_lists?.read),
    canManageLists: Boolean(perms.contact_lists?.manage),
    canReadSegments: Boolean(perms.segments?.read ?? perms.contacts?.read),
    canManageSegments: Boolean(perms.segments?.manage ?? perms.contact_lists?.manage),
    canManageTags: Boolean(perms.tags?.manage),
    canManageCustomFields: Boolean(perms.custom_fields?.manage),
  };
}
