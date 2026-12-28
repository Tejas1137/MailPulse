export const FORM_STATUSES = Object.freeze([
  'DRAFT',
  'PUBLISHED',
  'PAUSED',
  'ARCHIVED',
]);

export const FORM_SUBMISSION_STATUSES = Object.freeze([
  'ACCEPTED',
  'PENDING_VERIFICATION',
  'REJECTED',
  'SUPPRESSED',
  'DUPLICATE',
  'SPAM_BLOCKED',
]);

export const FORM_FIELD_TYPES = Object.freeze([
  'FIRST_NAME',
  'LAST_NAME',
  'EMAIL',
  'PHONE',
  'TEXT',
  'NUMBER',
  'DROPDOWN',
  'RADIO',
  'CHECKBOX',
  'DATE',
  'TEXTAREA',
]);

export const CONTACT_ATTRIBUTE_MAPPINGS = Object.freeze([
  'email',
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

export const DEFAULT_FIELD_MAPPINGS = Object.freeze({
  FIRST_NAME: 'firstName',
  LAST_NAME: 'lastName',
  EMAIL: 'email',
  PHONE: 'phone',
});

export const MAX_FORM_FIELDS = 25;
export const MAX_FIELD_OPTIONS = 50;
export const MAX_SUBMISSION_PAYLOAD_BYTES = 32 * 1024;
export const PUBLIC_SUBMIT_WINDOW_MS = 60 * 1000;
export const PUBLIC_SUBMIT_MAX_PER_WINDOW = 10;
export const DUPLICATE_WINDOW_MINUTES = 5;

export const HONEYPOT_FIELD_NAME = '_mp_website';

export const DEFAULT_FORM_FIELDS = Object.freeze([
  {
    key: 'email',
    type: 'EMAIL',
    label: 'Email Address',
    placeholder: 'you@company.com',
    required: true,
    mappingTarget: 'contact',
    mappingKey: 'email',
    options: [],
  },
  {
    key: 'first_name',
    type: 'FIRST_NAME',
    label: 'First Name',
    placeholder: 'Jane',
    required: false,
    mappingTarget: 'contact',
    mappingKey: 'firstName',
    options: [],
  },
]);

export const DEFAULT_CONSENT_CONFIG = Object.freeze({
  enabled: true,
  required: false,
  checkboxText: 'I agree to receive marketing emails and updates.',
  version: 'v1',
});

export const DEFAULT_STYLE_CONFIG = Object.freeze({
  primaryColor: '#4F46E5',
  backgroundColor: '#FFFFFF',
  borderRadius: 12,
  maxWidth: 560,
  buttonFullWidth: true,
});
