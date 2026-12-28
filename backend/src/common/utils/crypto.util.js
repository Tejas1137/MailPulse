import crypto from 'crypto';
import argon2 from 'argon2';

const ARGON2_OPTIONS = Object.freeze({
  type: argon2.argon2id,
  memoryCost: 65536,
  timeCost: 3,
  parallelism: 4,
});

const MIN_TOKEN_BYTES = 32;

/**
 * Hashes a plaintext password using Argon2id.
 * Returns only the encoded Argon2id hash string.
 */
export async function hashPassword(password) {
  if (typeof password !== 'string' || password.length === 0) {
    throw new Error('Password must be a non-empty string.');
  }

  return argon2.hash(password, ARGON2_OPTIONS);
}

/**
 * Verifies a plaintext password against an Argon2 hash.
 * Safely returns false for mismatched passwords or invalid hashes.
 */
export async function verifyPassword(passwordHash, password) {
  if (
    typeof passwordHash !== 'string' ||
    passwordHash.length === 0 ||
    typeof password !== 'string' ||
    password.length === 0
  ) {
    return false;
  }

  try {
    return await argon2.verify(passwordHash, password);
  } catch {
    return false;
  }
}

/**
 * Generates a cryptographically secure, URL-safe random token (base64url).
 * Uses at least 32 bytes of randomness.
 */
export function generateSecureToken(byteLength = MIN_TOKEN_BYTES) {
  if (!Number.isInteger(byteLength) || byteLength < MIN_TOKEN_BYTES) {
    throw new Error(`Token byte length must be an integer >= ${MIN_TOKEN_BYTES}.`);
  }

  return crypto.randomBytes(byteLength).toString('base64url');
}

/**
 * Produces a deterministic HMAC-SHA256 hex digest suitable for indexed MySQL lookups.
 * Never logs or exposes TOKEN_HASH_SECRET or the raw token.
 */
export function hashToken(token) {
  if (typeof token !== 'string' || token.length === 0) {
    throw new Error('Token must be a non-empty string.');
  }

  const secret = process.env.TOKEN_HASH_SECRET;
  if (typeof secret !== 'string' || secret.trim().length === 0) {
    throw new Error(
      'TOKEN_HASH_SECRET is not configured. Set it in the environment before hashing tokens.',
    );
  }

  return crypto.createHmac('sha256', secret).update(token, 'utf8').digest('hex');
}
