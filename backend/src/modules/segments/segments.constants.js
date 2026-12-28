import {
  CONSENT_STATUSES,
  CONTACT_STATUSES,
} from '../contacts/contacts.schemas';
import {
  CATCH_ALL_WARNING_MESSAGE,
  REJECTED_SUB_STATUSES,
  VERIFICATION_STATUSES,
  VERIFICATION_SUB_STATUSES,
} from '../email-verifier/email-verifier.constants';

export const MAX_SEGMENT_GROUPS = 5;
export const MAX_CONDITIONS_PER_GROUP = 20;
export const MAX_TOTAL_CONDITIONS = 50;
export const MAX_CONDITION_VALUE_LENGTH = 255;
export const MAX_IN_LAST_DAYS = 3650;

export const SEGMENT_MATCH_TYPES = Object.freeze(['ALL', 'ANY']);

export const OPERATORS_BY_DATA_TYPE = Object.freeze({
  STRING: [
    'is',
    'is_not',
    'contains',
    'does_not_contain',
    'starts_with',
    'ends_with',
    'is_empty',
    'is_not_empty',
  ],
  ENUM: ['is', 'is_not'],
  NULLABLE_ENUM: ['is', 'is_not', 'is_empty', 'is_not_empty'],
  LIST: ['in_list', 'not_in_list'],
  TAG: ['has_tag', 'does_not_have_tag'],
  NUMBER: ['is', 'is_not', 'greater_than', 'less_than', 'is_empty', 'is_not_empty'],
  DATE: ['is', 'is_not', 'before', 'after', 'in_last_days', 'is_empty', 'is_not_empty'],
  BOOLEAN: ['is', 'is_not', 'is_empty', 'is_not_empty'],
  DROPDOWN: ['is', 'is_not', 'is_empty', 'is_not_empty'],
});

export const OPERATOR_LABELS = Object.freeze({
  is: 'Is',
  is_not: 'Is not',
  contains: 'Contains',
  does_not_contain: 'Does not contain',
  starts_with: 'Starts with',
  ends_with: 'Ends with',
  is_empty: 'Is empty',
  is_not_empty: 'Is not empty',
  greater_than: 'Greater than',
  less_than: 'Less than',
  before: 'Before',
  after: 'After',
  in_last_days: 'In the last X days',
  in_list: 'Belongs to list',
  not_in_list: 'Does not belong to list',
  has_tag: 'Has tag',
  does_not_have_tag: 'Does not have tag',
});

export const VALUELESS_OPERATORS = new Set(['is_empty', 'is_not_empty']);

export const STANDARD_SEGMENT_FIELDS = Object.freeze([
  // Contact Information
  { key: 'email', label: 'Email', category: 'Contact Information', dataType: 'STRING', column: 'email' },
  { key: 'firstName', label: 'First Name', category: 'Contact Information', dataType: 'STRING', column: 'first_name' },
  { key: 'lastName', label: 'Last Name', category: 'Contact Information', dataType: 'STRING', column: 'last_name' },
  { key: 'country', label: 'Country', category: 'Contact Information', dataType: 'STRING', column: 'country' },
  { key: 'state', label: 'State', category: 'Contact Information', dataType: 'STRING', column: 'state' },
  { key: 'city', label: 'City', category: 'Contact Information', dataType: 'STRING', column: 'city' },
  { key: 'company', label: 'Company', category: 'Contact Information', dataType: 'STRING', column: 'company' },
  { key: 'jobTitle', label: 'Job Title', category: 'Contact Information', dataType: 'STRING', column: 'job_title' },
  // Contact Status
  { key: 'status', label: 'Contact Status', category: 'Contact Status', dataType: 'ENUM', column: 'status', options: CONTACT_STATUSES },
  { key: 'consentStatus', label: 'Consent Status', category: 'Contact Status', dataType: 'ENUM', column: 'consent_status', options: CONSENT_STATUSES },
  { key: 'verificationStatus', label: 'Email Verification Status', category: 'Contact Status', dataType: 'NULLABLE_ENUM', column: 'verification_status', options: VERIFICATION_STATUSES },
  { key: 'verificationSubStatus', label: 'Verification Sub-Status', category: 'Contact Status', dataType: 'NULLABLE_ENUM', column: 'verification_sub_status', options: VERIFICATION_SUB_STATUSES },
  // Audience Organization
  { key: 'listId', label: 'Contact List', category: 'Audience Organization', dataType: 'LIST' },
  { key: 'tagId', label: 'Tag', category: 'Audience Organization', dataType: 'TAG' },
]);

export const STANDARD_FIELD_MAP = new Map(
  STANDARD_SEGMENT_FIELDS.map((field) => [field.key, field]),
);

export const SUPPRESSED_CONTACT_STATUSES = Object.freeze([
  'UNSUBSCRIBED',
  'BOUNCED',
  'COMPLAINED',
]);

export const REJECTED_VERIFICATION_SUB_STATUS_LIST = Object.freeze(
  Array.from(REJECTED_SUB_STATUSES),
);

export { CATCH_ALL_WARNING_MESSAGE };
