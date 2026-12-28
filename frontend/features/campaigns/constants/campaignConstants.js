export const CAMPAIGN_STATUS_META = {
  DRAFT: { label: 'Draft', color: 'default' },
  READY: { label: 'Ready', color: 'success' },
  SCHEDULED: { label: 'Scheduled', color: 'processing' },
  QUEUED: { label: 'Queued', color: 'blue' },
  SENDING: { label: 'Sending', color: 'cyan' },
  PAUSED: { label: 'Paused', color: 'warning' },
  COMPLETED: { label: 'Completed', color: 'green' },
  CANCELLED: { label: 'Cancelled', color: 'volcano' },
  FAILED: { label: 'Failed', color: 'error' },
};

export const CAMPAIGN_STATUS_FILTER_OPTIONS = [
  { label: 'All Statuses', value: 'ALL' },
  ...Object.entries(CAMPAIGN_STATUS_META).map(([value, meta]) => ({
    label: meta.label,
    value,
  })),
];

export const RECIPIENT_SOURCE_OPTIONS = [
  {
    value: 'ALL_CONTACTS',
    label: 'All Eligible Contacts',
    description: 'Include all active organization contacts that pass verification and consent checks.',
  },
  {
    value: 'CONTACT_LIST',
    label: 'Contact List',
    description: 'Target members of a specific Contact List (still filtered by verification & consent).',
  },
  {
    value: 'SEGMENT',
    label: 'Saved Audience Segment',
    description: 'Target a dynamic saved segment (still filtered by verification & consent).',
  },
];

export const ELIGIBILITY_BUCKET_LABELS = {
  ELIGIBLE_VALID: { label: 'Eligible (Valid)', color: 'success' },
  ELIGIBLE_CATCH_ALL: { label: 'Eligible (Catch-All)', color: 'warning' },
  CATCH_ALL_EXCLUDED: { label: 'Catch-All Excluded', color: 'gold' },
  INVALID_VERIFICATION: { label: 'Invalid Email', color: 'error' },
  UNKNOWN_VERIFICATION: { label: 'Unknown Verification', color: 'default' },
  RISKY_VERIFICATION: { label: 'Risky Verification', color: 'volcano' },
  MISSING_OR_EXPIRED_VERIFICATION: { label: 'Missing / Expired', color: 'orange' },
  NO_CONSENT: { label: 'No Marketing Consent', color: 'magenta' },
  UNSUBSCRIBED: { label: 'Unsubscribed', color: 'default' },
  BOUNCED: { label: 'Bounced', color: 'red' },
  COMPLAINED: { label: 'Complained', color: 'red' },
  SUPPRESSED: { label: 'Suppressed', color: 'red' },
};

export function extractCampaignPermissions(membership) {
  const perms = membership?.role?.permissions || {};
  return {
    canReadCampaigns: Boolean(perms.campaigns?.read ?? perms.campaigns?.view),
    canCreateCampaigns: Boolean(perms.campaigns?.create),
    canUpdateCampaigns: Boolean(perms.campaigns?.update),
    canDeleteCampaigns: Boolean(perms.campaigns?.delete),
    canManageCampaigns: Boolean(perms.campaigns?.manage ?? perms.campaigns?.update),
  };
}
