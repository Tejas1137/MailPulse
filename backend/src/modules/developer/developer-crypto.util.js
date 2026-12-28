import crypto from 'node:crypto';

function getSecret(explicit) {
  const s = explicit || process.env.TOKEN_HASH_SECRET || process.env.JWT_ACCESS_SECRET;
  if (typeof s !== 'string' || s.trim().length < 16) {
    throw new Error('TOKEN_HASH_SECRET must be configured with at least 16 characters.');
  }
  return s;
}

function deriveAesKey(secret) {
  return crypto.createHash('sha256').update(getSecret(secret)).digest();
}

/**
 * Generates a high-entropy organization API key displayed ONCE on creation.
 * Format: mp_live_<8hex>_<32base64url>
 */
export function generateApiKey() {
  const prefixId = crypto.randomBytes(4).toString('hex');
  const randomPart = crypto.randomBytes(24).toString('base64url');
  const keyPrefix = `mp_live_${prefixId}`;
  const rawKey = `${keyPrefix}_${randomPart}`;
  return { rawKey, keyPrefix };
}

export function hashApiKey(rawKey, secret) {
  return crypto
    .createHmac('sha256', getSecret(secret))
    .update(String(rawKey || '').trim())
    .digest('hex');
}

export function verifyApiKeyHash(expectedHashHex, candidateHashHex) {
  if (typeof expectedHashHex !== 'string' || typeof candidateHashHex !== 'string') {
    return false;
  }
  const a = Buffer.from(expectedHashHex, 'utf8');
  const b = Buffer.from(candidateHashHex, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Generates an outbound webhook signing secret displayed ONCE on creation.
 */
export function generateWebhookSecret() {
  const secret = `whsec_${crypto.randomBytes(24).toString('base64url')}`;
  const secretPrefix = secret.slice(0, 14);
  return { secret, secretPrefix };
}

/**
 * Encrypts webhook signing secrets at rest with AES-256-GCM.
 */
export function encryptWebhookSecret(plainSecret, keySecret) {
  const key = deriveAesKey(keySecret);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(String(plainSecret), 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, encrypted]).toString('base64url');
}

export function decryptWebhookSecret(ciphertextB64, keySecret) {
  const key = deriveAesKey(keySecret);
  const buf = Buffer.from(String(ciphertextB64 || ''), 'base64url');
  if (buf.length < 29) {
    throw new Error('Encrypted webhook signing secret is malformed.');
  }
  const iv = buf.subarray(0, 12);
  const authTag = buf.subarray(12, 28);
  const ciphertext = buf.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

/**
 * Signs an outbound webhook payload with HMAC-SHA256 over `${timestamp}.${rawBody}`.
 */
export function signWebhookPayload({ rawBody, timestamp, secret }) {
  const signingBase = `${timestamp}.${rawBody}`;
  const sig = crypto
    .createHmac('sha256', String(secret || ''))
    .update(signingBase, 'utf8')
    .digest('hex');
  return `v1=${sig}`;
}

export function verifyWebhookPayloadSignature({ rawBody, timestamp, signatureHeader, secret }) {
  if (!signatureHeader || !timestamp || !secret) return false;
  const expected = signWebhookPayload({ rawBody, timestamp, secret });
  const a = Buffer.from(String(signatureHeader).trim(), 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
