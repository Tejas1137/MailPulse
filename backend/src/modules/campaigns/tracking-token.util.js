import crypto from 'crypto';

// Transparent 1x1 GIF for privacy-aware open tracking pixel.
export const TRANSPARENT_PIXEL_GIF = Buffer.from(
  'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
  'base64',
);

function deriveKey(secret) {
  if (typeof secret !== 'string' || secret.trim().length < 16) {
    throw new Error('TRACKING_TOKEN_SECRET (or fallback secret) must be at least 16 characters.');
  }
  return crypto.createHash('sha256').update(secret).digest();
}

/**
 * Encrypts tracking claims using AES-256-GCM so NO internal database IDs
 * or email addresses are readable or tamperable in tracking URLs.
 */
export function encryptTrackingToken(payload, secret) {
  const key = deriveKey(secret);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const json = JSON.stringify(payload);
  const encrypted = Buffer.concat([cipher.update(json, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, encrypted]).toString('base64url');
}

export function decryptTrackingToken(token, secret) {
  if (typeof token !== 'string' || token.length < 32 || token.length > 1024) {
    return null;
  }
  try {
    const key = deriveKey(secret);
    const buf = Buffer.from(token, 'base64url');
    // Reject non-canonical base64url encodings (prevents silent trailing padding-bit mutations).
    if (buf.toString('base64url') !== token) return null;
    if (buf.length < 29) return null;
    const iv = buf.subarray(0, 12);
    const authTag = buf.subarray(12, 28);
    const ciphertext = buf.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    return JSON.parse(decrypted);
  } catch {
    return null;
  }
}

/**
 * Strict safe destination URL check — allows ONLY http:// and https:// URLs.
 * Rejects javascript:, data:, vbscript:, ftp:, control chars, and protocol-relative URLs.
 */
export function isSafeHttpUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return false;
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Classifies bounce type safely from authenticated DSN / feedback metadata.
 */
export function classifyBounceType(rawType, smtpCode) {
  const norm = String(rawType || '').trim().toLowerCase();
  if (norm === 'hard' || norm === 'hard_bounce' || norm === 'permanent') {
    return 'HARD_BOUNCE';
  }
  if (norm === 'soft' || norm === 'soft_bounce' || norm === 'transient' || norm === 'temporary') {
    return 'SOFT_BOUNCE';
  }
  const code = Number(smtpCode || 0);
  if (code >= 500 && code < 600) return 'HARD_BOUNCE';
  if (code >= 400 && code < 500) return 'SOFT_BOUNCE';
  return 'UNKNOWN_BOUNCE';
}

export function generateLinkShortCode() {
  return crypto.randomBytes(16).toString('base64url');
}

export function injectOpenPixelHtml(html, pixelUrl) {
  if (!pixelUrl || typeof html !== 'string') return html || '';
  const safe = String(pixelUrl).replace(/"/g, '&quot;');
  const pixel = `<img src="${safe}" alt="" width="1" height="1" style="display:block;width:1px;height:1px;border:0;opacity:0;" />`;
  if (/<\/body>/i.test(html)) {
    return html.replace(/<\/body>/i, `${pixel}\n</body>`);
  }
  return `${html}\n${pixel}`;
}

/**
 * Rewrites eligible <a href="http(s)://..."> links in HTML via async callback.
 * Preserves unsubscribe links, mailto:, tel:, #anchors, and tracking URLs untouched.
 */
export async function rewriteTrackableLinksHtml(html, { excludeSubstrings = [], createTrackingUrl }) {
  if (typeof html !== 'string' || typeof createTrackingUrl !== 'function') {
    return html || '';
  }

  const hrefRegex = /(<a\b[^>]*?\bhref\s*=\s*)(["'])(https?:\/\/[^"']+)\2/gi;
  const matches = [];
  let match;
  while ((match = hrefRegex.exec(html)) !== null) {
    matches.push({
      start: match.index,
      end: hrefRegex.lastIndex,
      prefix: match[1],
      quote: match[2],
      url: match[3],
    });
  }

  if (matches.length === 0) return html;

  let result = '';
  let cursor = 0;
  for (const m of matches) {
    result += html.slice(cursor, m.start);
    const lowerUrl = m.url.toLowerCase();
    const shouldSkip =
      !isSafeHttpUrl(m.url) ||
      lowerUrl.includes('/unsubscribe') ||
      lowerUrl.includes('/public/track/') ||
      excludeSubstrings.some((sub) => sub && lowerUrl.includes(String(sub).toLowerCase()));

    if (shouldSkip) {
      result += `${m.prefix}${m.quote}${m.url}${m.quote}`;
    } else {
      const tracked = await createTrackingUrl(m.url);
      result += `${m.prefix}${m.quote}${tracked || m.url}${m.quote}`;
    }
    cursor = m.end;
  }
  result += html.slice(cursor);
  return result;
}
