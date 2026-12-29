import crypto from 'node:crypto';
import { ServiceUnavailableException } from '@nestjs/common';
import * as OTPAuth from 'otpauth';
import QRCode from 'qrcode';

export const MFA_ISSUER = 'MailPulse';
export const MFA_DIGITS = 6;
export const MFA_PERIOD_SECONDS = 30;
export const MFA_WINDOW_STEPS = 1; // +/- 30s clock skew tolerance
export const RECOVERY_CODE_COUNT = 10;
export const MFA_CHALLENGE_TTL_MS = 5 * 60 * 1000; // 5 minutes
export const MFA_CHALLENGE_MAX_ATTEMPTS = 5;

const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MFA_ENVELOPE_VERSION = 'v1';

/**
 * Strictly resolves the dedicated MFA encryption key from environment configuration.
 * NEVER falls back to JWT_ACCESS_SECRET, PLATFORM_ADMIN_JWT_SECRET, or any hardcoded key!
 */
export function resolveMfaEncryptionKey(configService) {
  const raw =
    configService?.get?.('platformAdmin.mfaEncryptionKey') ||
    process.env.PLATFORM_ADMIN_MFA_ENCRYPTION_KEY ||
    '';

  if (typeof raw !== 'string' || raw.trim().length < 32) {
    throw new ServiceUnavailableException({
      code: 'MFA_ENCRYPTION_KEY_NOT_CONFIGURED',
      message:
        'Platform MFA encryption key (PLATFORM_ADMIN_MFA_ENCRYPTION_KEY, min 32 chars) is not configured.',
    });
  }

  return raw.trim();
}

function deriveAesKey(rawKey) {
  return crypto
    .createHash('sha256')
    .update(`mailpulse::super-admin-mfa::aes256gcm::${rawKey}`, 'utf8')
    .digest();
}

function deriveRecoveryHmacKey(rawKey) {
  return crypto
    .createHmac('sha256', rawKey)
    .update('mailpulse::super-admin-mfa::recovery-hmac::v1', 'utf8')
    .digest();
}

function deriveChallengeHmacKey(rawKey) {
  return crypto
    .createHmac('sha256', rawKey)
    .update('mailpulse::super-admin-mfa::challenge-hmac::v1', 'utf8')
    .digest();
}

/**
 * Encrypts a plaintext TOTP secret using AES-256-GCM with a versioned envelope:
 *   `v1:<iv_b64url>:<authTag_b64url>:<ciphertext_b64url>`
 *
 * Key rotation note: future versions can introduce `v2:` while still reading `v1:`
 * envelopes with the retired key until all admins re-encrypt.
 */
export function encryptMfaSecret(plainBase32Secret, rawKey) {
  const key = deriveAesKey(rawKey);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(String(plainBase32Secret), 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return [
    MFA_ENVELOPE_VERSION,
    iv.toString('base64url'),
    authTag.toString('base64url'),
    ciphertext.toString('base64url'),
  ].join(':');
}

export const MAX_MFA_ENVELOPE_LENGTH = 1024;

export function decryptMfaSecret(envelope, rawKey) {
  if (
    typeof envelope !== 'string' ||
    envelope.length === 0 ||
    envelope.length > MAX_MFA_ENVELOPE_LENGTH
  ) {
    throw new Error('Encrypted MFA secret envelope is invalid or exceeds maximum allowed length.');
  }
  const parts = envelope.split(':');
  if (parts.length !== 4 || parts[0] !== MFA_ENVELOPE_VERSION) {
    throw new Error('Encrypted MFA secret envelope is invalid or uses an unsupported version.');
  }
  const iv = Buffer.from(parts[1], 'base64url');
  const authTag = Buffer.from(parts[2], 'base64url');
  const ciphertext = Buffer.from(parts[3], 'base64url');
  // Reject non-canonical base64url encodings (prevents silent trailing padding-bit mutations).
  if (
    iv.toString('base64url') !== parts[1] ||
    authTag.toString('base64url') !== parts[2] ||
    ciphertext.toString('base64url') !== parts[3]
  ) {
    throw new Error('Encrypted MFA secret contains non-canonical base64url encoding.');
  }
  if (iv.length !== 12 || authTag.length !== 16 || ciphertext.length === 0) {
    throw new Error('Encrypted MFA secret components are malformed.');
  }
  const key = deriveAesKey(rawKey);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

/**
 * Generates a new cryptographically secure TOTP secret (20 random bytes -> Base32),
 * standard otpauth:// URI with issuer `MailPulse`, and server-rendered QR PNG data URL.
 */
export async function generateTotpEnrollment(adminEmail) {
  const secretObj = new OTPAuth.Secret({ size: 20 });
  const totp = new OTPAuth.TOTP({
    issuer: MFA_ISSUER,
    label: String(adminEmail || 'admin').trim().toLowerCase(),
    algorithm: 'SHA1',
    digits: MFA_DIGITS,
    period: MFA_PERIOD_SECONDS,
    secret: secretObj,
  });
  const otpauthUri = totp.toString();
  const qrCodeDataUrl = await QRCode.toDataURL(otpauthUri, {
    width: 220,
    margin: 2,
    errorCorrectionLevel: 'M',
  });

  return {
    secretBase32: secretObj.base32,
    otpauthUri,
    qrCodeDataUrl,
    issuer: MFA_ISSUER,
    digits: MFA_DIGITS,
    period: MFA_PERIOD_SECONDS,
  };
}

/**
 * Verifies a 6-digit TOTP code against a Base32 secret (constant-time via OTPAuth).
 * Never logs the OTP or secret.
 */
export function verifyTotpCode(secretBase32, candidateCode) {
  const normalized = String(candidateCode || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(normalized) || !secretBase32) {
    return false;
  }
  try {
    const totp = new OTPAuth.TOTP({
      issuer: MFA_ISSUER,
      algorithm: 'SHA1',
      digits: MFA_DIGITS,
      period: MFA_PERIOD_SECONDS,
      secret: OTPAuth.Secret.fromBase32(secretBase32),
    });
    const delta = totp.validate({ token: normalized, window: MFA_WINDOW_STEPS });
    return delta !== null;
  } catch {
    return false;
  }
}

export function normalizeRecoveryCode(rawCode) {
  return String(rawCode || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

/**
 * Generates `count` (default 10) high-entropy recovery codes formatted `XXXX-XXXX-XXXX`
 * (~60 bits entropy each) plus their hashed DB representations.
 */
export function generateRecoveryCodes(rawKey, count = RECOVERY_CODE_COUNT) {
  const plainCodes = [];
  const hashedEntries = [];
  const hmacKey = deriveRecoveryHmacKey(rawKey);

  for (let i = 0; i < count; i++) {
    const bytes = crypto.randomBytes(12);
    let chars = '';
    for (let j = 0; j < 12; j++) {
      chars += RECOVERY_ALPHABET[bytes[j] % RECOVERY_ALPHABET.length];
    }
    const formatted = `${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
    const normalized = normalizeRecoveryCode(formatted);
    const hash = crypto.createHmac('sha256', hmacKey).update(normalized, 'utf8').digest('hex');

    plainCodes.push(formatted);
    hashedEntries.push({ hash, usedAt: null });
  }

  return { plainCodes, hashedEntries };
}

export function hashRecoveryCode(rawCode, rawKey) {
  const normalized = normalizeRecoveryCode(rawCode);
  if (normalized.length < 8) return '';
  const hmacKey = deriveRecoveryHmacKey(rawKey);
  return crypto.createHmac('sha256', hmacKey).update(normalized, 'utf8').digest('hex');
}

export function findUnusedRecoveryCodeIndex(entries, rawCode, rawKey) {
  if (!Array.isArray(entries) || entries.length === 0) return -1;
  const candidateHex = hashRecoveryCode(rawCode, rawKey);
  if (!candidateHex) return -1;
  const candidateBuf = Buffer.from(candidateHex, 'utf8');

  let matchedIndex = -1;
  for (let i = 0; i < entries.length; i++) {
    const item = entries[i];
    if (!item || item.usedAt || typeof item.hash !== 'string') continue;
    const targetBuf = Buffer.from(item.hash, 'utf8');
    if (targetBuf.length === candidateBuf.length && crypto.timingSafeEqual(targetBuf, candidateBuf)) {
      matchedIndex = i;
    }
  }
  return matchedIndex;
}

export function hashMfaChallengeToken(rawToken, rawKey) {
  if (typeof rawToken !== 'string' || !rawToken) {
    throw new Error('MFA challenge token must be a non-empty string.');
  }
  const hmacKey = deriveChallengeHmacKey(rawKey);
  return crypto.createHmac('sha256', hmacKey).update(rawToken, 'utf8').digest('hex');
}
