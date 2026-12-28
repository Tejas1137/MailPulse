export const AUTOMATION_WORKFLOW_STATUSES = Object.freeze([
  'DRAFT',
  'READY',
  'ACTIVE',
  'PAUSED',
  'CANCELLED',
]);

export const AUTOMATION_NODE_TYPES = Object.freeze([
  'TRIGGER',
  'ACTION',
  'CONDITION',
  'WAIT',
]);

export const AUTOMATION_TRIGGER_TYPES = Object.freeze([
  'CONTACT_CREATED',
  'CONTACT_UPDATED',
  'CONTACT_ADDED_TO_LIST',
  'CONTACT_TAG_ADDED',
  'FORM_SUBMITTED',
]);

export const AUTOMATION_ACTION_SUBTYPES = Object.freeze([
  'ADD_TAG',
  'REMOVE_TAG',
  'UPDATE_CONTACT',
  'SEND_EMAIL',
]);

export const AUTOMATION_CONDITION_SUBTYPES = Object.freeze([
  'RULE_GROUP',
]);

export const AUTOMATION_WAIT_SUBTYPES = Object.freeze([
  'DELAY',
]);

export const WAIT_UNITS = Object.freeze(['MINUTES', 'HOURS', 'DAYS']);

export const AUTOMATION_EXECUTION_STATUSES = Object.freeze([
  'PENDING',
  'RUNNING',
  'WAITING',
  'COMPLETED',
  'FAILED',
  'CANCELLED',
  'PAUSED',
]);

export const AUTOMATION_STEP_STATUSES = Object.freeze([
  'PENDING',
  'RUNNING',
  'COMPLETED',
  'SKIPPED',
  'FAILED',
]);

export const EDITABLE_WORKFLOW_STATUSES = new Set(['DRAFT', 'READY', 'PAUSED']);

export const ALLOWED_CONTACT_UPDATE_FIELDS = Object.freeze([
  'firstName',
  'lastName',
  'phone',
  'company',
  'jobTitle',
  'country',
  'state',
  'city',
  'timezone',
]);

export const CONDITION_FIELDS = Object.freeze([
  'consentStatus',
  'status',
  'listMembership',
  'tagMembership',
  'segmentMembership',
  'customField',
  'verificationEligible',
  'emailSuppressed',
]);

export const CONDITION_OPERATORS = Object.freeze([
  'EQUALS',
  'NOT_EQUALS',
  'CONTAINS',
  'NOT_CONTAINS',
  'EXISTS',
  'NOT_EXISTS',
  'IN',
  'NOT_IN',
  'GT',
  'GTE',
  'LT',
  'LTE',
  'IS_TRUE',
  'IS_FALSE',
]);

export const MAX_NODES_PER_WORKFLOW = 50;
export const MAX_STEPS_PER_EXECUTION_DEFAULT = 50;
export const MAX_STEPS_PER_EXECUTION_LIMIT = 200;
export const MAX_WAIT_DAYS = 365;
export const MAX_WAIT_MS = MAX_WAIT_DAYS * 24 * 60 * 60 * 1000;
export const MAX_CONDITION_RULES = 20;

export const TRIGGER_METADATA = Object.freeze([
  {
    type: 'CONTACT_CREATED',
    label: 'Contact Created',
    description: 'Starts when a new contact is added to your organization.',
  },
  {
    type: 'CONTACT_UPDATED',
    label: 'Contact Updated',
    description: 'Starts when an existing contact profile is updated.',
  },
  {
    type: 'CONTACT_ADDED_TO_LIST',
    label: 'Contact Added to List',
    description: 'Starts when a verified contact is assigned to a selected contact list.',
  },
  {
    type: 'CONTACT_TAG_ADDED',
    label: 'Contact Assigned Tag',
    description: 'Starts when a selected tag is assigned to a contact.',
  },
  {
    type: 'FORM_SUBMITTED',
    label: 'Form Submitted',
    description: 'Starts when a published signup form receives a valid submission.',
  },
]);

export const ACTION_METADATA = Object.freeze([
  {
    subType: 'ADD_TAG',
    label: 'Add Tag',
    description: 'Assign an organization tag to the contact.',
  },
  {
    subType: 'REMOVE_TAG',
    label: 'Remove Tag',
    description: 'Remove an organization tag from the contact.',
  },
  {
    subType: 'UPDATE_CONTACT',
    label: 'Update Contact Field',
    description: 'Update supported profile or custom attributes (never consent or verification).',
  },
  {
    subType: 'SEND_EMAIL',
    label: 'Send Campaign Email',
    description: 'Prepares an automated email send (requires consent, verification, and SMTP enabled).',
  },
]);

export function computeWaitDelayMs(duration, unit) {
  const num = Number(duration);
  if (!Number.isFinite(num) || num <= 0) return 0;
  switch (unit) {
    case 'MINUTES':
      return Math.round(num * 60 * 1000);
    case 'HOURS':
      return Math.round(num * 60 * 60 * 1000);
    case 'DAYS':
      return Math.round(num * 24 * 60 * 60 * 1000);
    default:
      return 0;
  }
}
