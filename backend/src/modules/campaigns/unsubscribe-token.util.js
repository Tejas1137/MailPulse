import crypto from 'crypto';

function base64UrlEncode(input) {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input) {
  return Buffer.from(String(input || ''), 'base64url').toString('utf8');
}

function getSigningKey(secret) {
  if (typeof secret !== 'string' || secret.trim().length < 16) {
    throw new Error(
      'UNSUBSCRIBE_TOKEN_SECRET (or TOKEN_HASH_SECRET) must be configured with at least 16 characters.',
    );
  }
  return secret;
}

/**
 * Signs an opaque URL-safe unsubscribe token using HMAC-SHA256.
 * Never embeds credentials or raw secrets; verified with constant-time comparison.
 */
export function signUnsubscribeToken({ organizationId, campaignId, email }, secret) {
  const key = getSigningKey(secret);
  const payload = JSON.stringify({
    v: 1,
    o: organizationId,
    c: campaignId || null,
    e: String(email || '').trim().toLowerCase(),
    iat: Math.floor(Date.now() / 1000),
  });
  const encodedPayload = base64UrlEncode(payload);
  const sig = crypto
    .createHmac('sha256', key)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${sig}`;
}

export function verifyUnsubscribeToken(token, secret) {
  if (typeof token !== 'string' || !token.includes('.')) {
    return null;
  }
  const key = getSigningKey(secret);
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', key)
    .update(encodedPayload)
    .digest('base64url');

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const data = JSON.parse(base64UrlDecode(encodedPayload));
    if (!data || data.v !== 1 || !data.o || !data.e) {
      return null;
    }
    return {
      organizationId: String(data.o),
      campaignId: data.c ? String(data.c) : null,
      email: String(data.e).trim().toLowerCase(),
    };
  } catch {
    return null;
  }
}

export function buildUnsubscribeHeaders({ oneClickApiUrl, webUnsubscribeUrl }) {
  const listValues = [];
  if (oneClickApiUrl) listValues.push(`<${oneClickApiUrl}>`);
  if (webUnsubscribeUrl && webUnsubscribeUrl !== oneClickApiUrl) {
    listValues.push(`<${webUnsubscribeUrl}>`);
  }
  if (listValues.length === 0) return {};
  return {
    'List-Unsubscribe': listValues.join(', '),
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  };
}

export function injectUnsubscribeFooterHtml(html, unsubscribeUrl) {
  if (!unsubscribeUrl) return html || '';
  const safeUrl = String(unsubscribeUrl).replace(/"/g, '&quot;');
  const footer = `<div style="margin-top:24px;padding-top:12px;border-top:1px solid #e5e7eb;font-family:Arial,sans-serif;font-size:12px;color:#6b7280;text-align:center;">
  You received this email because you subscribed to updates.
  <a href="${safeUrl}" style="color:#4f46e5;text-decoration:underline;">Unsubscribe</a>
</div>`;
  if (typeof html !== 'string' || !html.trim()) {
    return `<html><body>${footer}</body></html>`;
  }
  if (/<\/body>/i.test(html)) {
    return html.replace(/<\/body>/i, `${footer}\n</body>`);
  }
  return `${html}\n${footer}`;
}

export function injectUnsubscribeFooterText(text, unsubscribeUrl) {
  if (!unsubscribeUrl) return text || '';
  const base = typeof text === 'string' ? text.trimEnd() : '';
  return `${base}\n\n---\nTo unsubscribe from future marketing emails, visit: ${unsubscribeUrl}`;
}

/**
 * Verifies HMAC-SHA256 webhook signatures for Postfix DSN / feedback ingestion.
 */
export function verifyWebhookSignature(rawBody, signatureHeader, secret) {
  if (!secret || typeof secret !== 'string' || !signatureHeader) return false;
  const provided = String(signatureHeader).replace(/^sha256=/i, '').trim();
  if (!provided) return false;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(typeof rawBody === 'string' ? rawBody : JSON.stringify(rawBody ?? {}))
    .digest('hex');
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
