import crypto from 'node:crypto';
import { QUEUE_NAMES } from '../../queues/queue.constants';

export const PLATFORM_JWT_ISSUER = 'mailpulse-platform';
export const PLATFORM_JWT_AUDIENCE = 'mailpulse-super-admin';
export const PLATFORM_TOKEN_TYPE = 'platform_admin_access';

export const PLATFORM_REFRESH_COOKIE = 'mp_platform_refresh';
export const PLATFORM_CSRF_COOKIE = 'mp_platform_csrf';
export const PLATFORM_CSRF_HEADER = 'x-platform-csrf';
export const PLATFORM_COOKIE_PATH = '/api/v1/super-admin/auth';

export const PLATFORM_ACCESS_TTL = '15m';
export const PLATFORM_REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const PLATFORM_MAX_FAILED_LOGINS = 5;
export const PLATFORM_LOCKOUT_MS = 15 * 60 * 1000;

export const MONITORED_QUEUES = Object.freeze([
  QUEUE_NAMES.CAMPAIGN_SEND,
  QUEUE_NAMES.CAMPAIGN_RECIPIENT,
  QUEUE_NAMES.CAMPAIGN_SCHEDULE,
  QUEUE_NAMES.CAMPAIGN_EVENTS,
  QUEUE_NAMES.EMAIL_VERIFICATION,
  QUEUE_NAMES.CONTACT_IMPORT,
  QUEUE_NAMES.AUTOMATION_EXECUTION,
  QUEUE_NAMES.WEBHOOK_DELIVERY,
]);

export const PLATFORM_ROLE_PERMISSIONS = Object.freeze({
  SUPER_ADMIN: Object.freeze([
    'dashboard.view',
    'organizations.view',
    'organizations.manage',
    'users.view',
    'users.manage',
    'campaigns.view',
    'infrastructure.view',
    'domains.view',
    'abuse.view',
    'system.view',
    'auditLogs.view',
  ]),
  SUPPORT_ADMIN: Object.freeze([
    'dashboard.view',
    'organizations.view',
    'users.view',
    'campaigns.view',
    'infrastructure.view',
    'domains.view',
    'abuse.view',
    'system.view',
  ]),
  SECURITY_ADMIN: Object.freeze([
    'dashboard.view',
    'organizations.view',
    'organizations.manage',
    'users.view',
    'users.manage',
    'campaigns.view',
    'infrastructure.view',
    'domains.view',
    'abuse.view',
    'system.view',
    'auditLogs.view',
  ]),
  READ_ONLY: Object.freeze([
    'dashboard.view',
    'organizations.view',
    'users.view',
    'campaigns.view',
    'infrastructure.view',
    'domains.view',
    'abuse.view',
    'system.view',
  ]),
});

/**
 * Derives a domain-separated signing secret for platform admin access JWTs.
 * Uses dedicated `PLATFORM_ADMIN_JWT_SECRET` when configured, otherwise derives
 * an independent key via HMAC-SHA256 domain separation so customer JWTs can
 * NEVER verify as platform admin tokens (and vice versa).
 */
export function resolvePlatformJwtSecret(configService) {
  const dedicated =
    process.env.PLATFORM_ADMIN_JWT_SECRET ||
    configService?.get?.('platformAdmin.jwtSecret');
  if (typeof dedicated === 'string' && dedicated.trim().length >= 24) {
    return dedicated.trim();
  }
  const base =
    configService?.get?.('jwt.accessSecret') ||
    process.env.JWT_ACCESS_SECRET ||
    '';
  if (!base || base.length < 16) {
    throw new Error('Platform admin JWT secret cannot be derived: missing JWT_ACCESS_SECRET.');
  }
  return crypto
    .createHmac('sha256', base)
    .update('mailpulse::super-admin::access-token::v1', 'utf8')
    .digest('hex');
}

export function timingSafeEqualStrings(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Strips any potential secret-bearing keys or long credential strings from metadata/errors.
 */
const REDACTED_KEYS = /(password|secret|token|apikey|api_key|authorization|cookie|hash|credential)/i;

export function sanitizePlatformErrorText(input, maxLen = 180) {
  const str = String(input || 'Unknown error');
  return str
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/mp_live_[A-Za-z0-9._-]+/gi, 'mp_live_[REDACTED]')
    .replace(/re_[A-Za-z0-9._-]+/gi, 're_[REDACTED]')
    .slice(0, maxLen);
}

export function redactSensitiveObject(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(redactSensitiveObject);
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (REDACTED_KEYS.test(k)) {
      out[k] = '[REDACTED]';
    } else if (v && typeof v === 'object') {
      out[k] = redactSensitiveObject(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}
