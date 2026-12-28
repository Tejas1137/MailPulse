import crypto from 'node:crypto';
import {
  HONEYPOT_FIELD_NAME,
  PUBLIC_SUBMIT_MAX_PER_WINDOW,
  PUBLIC_SUBMIT_WINDOW_MS,
} from './forms.constants';

const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;

/**
 * Strips any HTML tags, script blocks, or control characters from user-provided
 * form labels, headings, descriptions, and messages. Prevents stored XSS.
 */
export function sanitizePlainText(input, maxLength = 500) {
  if (typeof input !== 'string') return '';
  return input
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/javascript\s*:/gi, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLength);
}

/**
 * Validates optional redirect URLs to strictly allow only http:// or https://
 * URLs without embedded credentials or executable schemes.
 */
export function isSafeHttpUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    return true;
  } catch {
    return false;
  }
}

export function sanitizeHexColor(raw, fallback = '#4F46E5') {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  return HEX_COLOR_REGEX.test(trimmed) ? trimmed : fallback;
}

/**
 * Builds a privacy-safe salted SHA-256 hash of a requester identifier (IP + UA)
 * so raw IP addresses are never persisted in MySQL.
 */
export function hashRequesterIdentifier(ip = '', userAgent = '') {
  const salt = process.env.TOKEN_HASH_SECRET || 'mailpulse-form-source-salt';
  return crypto
    .createHash('sha256')
    .update(`${salt}:${String(ip || 'unknown').slice(0, 64)}:${String(userAgent || '').slice(0, 128)}`)
    .digest('hex');
}

/**
 * Deterministic idempotency key for duplicate-submission protection inside a
 * bounded time bucket (e.g. 5 minutes).
 */
export function buildSubmissionIdempotencyKey({ formId, normalizedEmail, clientSubmissionId = '' }) {
  if (clientSubmissionId && typeof clientSubmissionId === 'string' && clientSubmissionId.trim().length >= 8) {
    return crypto
      .createHash('sha256')
      .update(`client:${formId}:${normalizedEmail}:${clientSubmissionId.trim().slice(0, 100)}`)
      .digest('hex');
  }
  const bucket = Math.floor(Date.now() / (5 * 60 * 1000));
  return crypto
    .createHash('sha256')
    .update(`auto:${formId}:${normalizedEmail}:${bucket}`)
    .digest('hex');
}

/**
 * Checks hidden honeypot field; any non-empty value indicates automated spam.
 */
export function isHoneypotTriggered(body = {}) {
  const val = body?.[HONEYPOT_FIELD_NAME];
  return typeof val === 'string' ? val.trim().length > 0 : Boolean(val);
}

/**
 * Safe sliding-window in-memory rate limiter for public form submissions
 * (complements NestJS global ThrottlerGuard with stricter per-form+source limits).
 */
export function createPublicRateLimiter({
  windowMs = PUBLIC_SUBMIT_WINDOW_MS,
  maxRequests = PUBLIC_SUBMIT_MAX_PER_WINDOW,
} = {}) {
  const buckets = new Map();

  return {
    check(key) {
      const now = Date.now();
      const cutoff = now - windowMs;
      const list = (buckets.get(key) || []).filter((ts) => ts > cutoff);
      if (list.length >= maxRequests) {
        buckets.set(key, list);
        return {
          allowed: false,
          remaining: 0,
          retryAfterSeconds: Math.max(1, Math.ceil((list[0] + windowMs - now) / 1000)),
        };
      }
      list.push(now);
      buckets.set(key, list);

      // Periodic lightweight pruning so map stays bounded
      if (buckets.size > 5000) {
        for (const [k, v] of buckets.entries()) {
          if (v.length === 0 || v[v.length - 1] <= cutoff) {
            buckets.delete(k);
          }
        }
      }

      return {
        allowed: true,
        remaining: Math.max(0, maxRequests - list.length),
        retryAfterSeconds: 0,
      };
    },
    reset() {
      buckets.clear();
    },
  };
}

/**
 * Builds a strictly safe, script-free iframe embed snippet for a published form.
 */
export function buildSafeEmbedSnippet({ frontendUrl, publicSlug, maxWidth = 560 }) {
  const base = String(frontendUrl || 'http://localhost:3000').replace(/\/+$/, '');
  const encodedSlug = encodeURIComponent(String(publicSlug || ''));
  const hostedUrl = `${base}/f/${encodedSlug}`;
  const width = Math.min(900, Math.max(320, Number(maxWidth) || 560));

  const iframeHtml = `<iframe src="${hostedUrl}" width="100%" height="580" style="max-width:${width}px;border:0;border-radius:12px;" loading="lazy" sandbox="allow-forms allow-same-origin allow-scripts" referrerpolicy="strict-origin-when-cross-origin" title="MailPulse Signup Form"></iframe>`;

  return {
    hostedUrl,
    iframeHtml,
  };
}
