export const API_KEY_SCOPES = Object.freeze([
  'contacts:read',
  'contacts:write',
  'lists:read',
  'lists:write',
  'tags:read',
  'tags:write',
  'campaigns:read',
  'templates:read',
  'forms:read',
  'forms:write',
  'landing_pages:read',
  'reports:read',
]);

export const WEBHOOK_EVENTS = Object.freeze([
  'contact.created',
  'contact.updated',
  'contact.added_to_list',
  'contact.tag_added',
  'form.submitted',
  'form.opt_in_confirmed',
  'landing_page.published',
  'campaign.sent',
  'campaign.delivered',
  'campaign.bounced',
  'campaign.complained',
  'campaign.unsubscribed',
  'automation.completed',
  'automation.failed',
]);

export const API_KEY_STATUSES = Object.freeze(['ACTIVE', 'REVOKED', 'EXPIRED']);
export const WEBHOOK_SUBSCRIPTION_STATUSES = Object.freeze(['ACTIVE', 'PAUSED', 'DISABLED']);
export const WEBHOOK_DELIVERY_STATUSES = Object.freeze([
  'PENDING',
  'PROCESSING',
  'SUCCEEDED',
  'FAILED',
  'DEAD_LETTER',
]);

export const DEFAULT_API_RATE_LIMIT_PER_KEY = 120; // per minute
export const DEFAULT_API_RATE_LIMIT_PER_ORG = 600; // per minute
export const WEBHOOK_MAX_ATTEMPTS = 5;
export const WEBHOOK_TIMEOUT_MS = 8000;
export const WEBHOOK_MAX_RESPONSE_BYTES = 2048;

export const API_SCOPE_DESCRIPTIONS = Object.freeze([
  { scope: 'contacts:read', label: 'Read Contacts', description: 'List and retrieve contacts.' },
  { scope: 'contacts:write', label: 'Write Contacts', description: 'Create and update contacts (consent/verification rules enforced).' },
  { scope: 'lists:read', label: 'Read Lists', description: 'List contact lists.' },
  { scope: 'lists:write', label: 'Write Lists', description: 'Create lists and assign verified contacts.' },
  { scope: 'tags:read', label: 'Read Tags', description: 'List organization tags.' },
  { scope: 'tags:write', label: 'Write Tags', description: 'Create tags and assign them to contacts.' },
  { scope: 'campaigns:read', label: 'Read Campaigns', description: 'Read-only access to campaign summaries.' },
  { scope: 'templates:read', label: 'Read Templates', description: 'Read-only access to email template metadata.' },
  { scope: 'forms:read', label: 'Read Forms', description: 'List and inspect signup forms.' },
  { scope: 'forms:write', label: 'Write Forms', description: 'Create draft signup forms.' },
  { scope: 'landing_pages:read', label: 'Read Landing Pages', description: 'Read-only access to landing pages.' },
  { scope: 'reports:read', label: 'Read Reports', description: 'Read-only access to reporting overview metrics.' },
]);
