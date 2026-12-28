export const CAMPAIGN_TYPES = Object.freeze(['REGULAR', 'AUTOMATED']);

export const CAMPAIGN_STATUSES = Object.freeze([
  'DRAFT',
  'READY',
  'SCHEDULED',
  'QUEUED',
  'SENDING',
  'PAUSED',
  'COMPLETED',
  'CANCELLED',
  'FAILED',
]);

export const CAMPAIGN_RECIPIENT_SOURCES = Object.freeze([
  'ALL_CONTACTS',
  'CONTACT_LIST',
  'SEGMENT',
]);

export const EDITABLE_CAMPAIGN_STATUSES = new Set(['DRAFT', 'READY']);

export const LOCKED_SENDING_STATUSES = new Set([
  'SCHEDULED',
  'QUEUED',
  'SENDING',
  'PAUSED',
  'COMPLETED',
  'CANCELLED',
  'FAILED',
]);

// Explicitly safe fields allowed to be updated even after a campaign has started sending.
export const SAFE_POST_SEND_FIELDS = new Set(['name', 'expectedVersion']);

export const RISKY_SUB_STATUSES_NO_SUPPRESSION = Object.freeze([
  'DISPOSABLE',
  'ROLE_BASED',
  'ROLE_BASED_CATCH_ALL',
  'TOXIC',
  'POSSIBLE_TRAP',
]);

export const RISKY_PRIMARY_STATUSES = Object.freeze([
  'SPAMTRAP',
  'ABUSE',
  'DO_NOT_MAIL',
]);
