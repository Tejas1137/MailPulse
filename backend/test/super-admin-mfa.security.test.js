'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const OTPAuth = require('otpauth');

const {
  decryptMfaSecret,
  encryptMfaSecret,
  findUnusedRecoveryCodeIndex,
  generateRecoveryCodes,
  generateTotpEnrollment,
  hashMfaChallengeToken,
  resolveMfaEncryptionKey,
  verifyTotpCode,
} = require('../dist/modules/super-admin/super-admin-mfa.util');
const {
  mfaVerifyChallengeSchema,
} = require('../dist/modules/super-admin/super-admin.schemas');

const TEST_MFA_KEY = 'phase10j1-test-mfa-encryption-key-minimum-32-chars!!';

test('resolveMfaEncryptionKey fails closed when missing or too short (never uses JWT secret)', () => {
  const old = process.env.PLATFORM_ADMIN_MFA_ENCRYPTION_KEY;
  delete process.env.PLATFORM_ADMIN_MFA_ENCRYPTION_KEY;
  try {
    assert.throws(
      () => resolveMfaEncryptionKey({ get: (k) => (k === 'jwt.accessSecret' ? 'x'.repeat(64) : undefined) }),
      (err) => err.status === 503,
    );
    assert.throws(
      () => resolveMfaEncryptionKey({ get: () => 'too-short' }),
      (err) => err.status === 503,
    );
  } finally {
    if (old !== undefined) process.env.PLATFORM_ADMIN_MFA_ENCRYPTION_KEY = old;
  }
});

test('encryptMfaSecret / decryptMfaSecret use AES-256-GCM v1 envelope and reject tampering', () => {
  const plain = 'JBSWY3DPEHPK3PXP';
  const env = encryptMfaSecret(plain, TEST_MFA_KEY);
  assert.ok(env.startsWith('v1:'));
  assert.equal(env.includes(plain), false);
  assert.equal(decryptMfaSecret(env, TEST_MFA_KEY), plain);

  // Deterministically mutate a real ciphertext byte (byte 0) -> MUST fail auth tag!
  const parts = env.split(':');
  const ctBuf = Buffer.from(parts[3], 'base64url');
  ctBuf[0] ^= 0xff;
  parts[3] = ctBuf.toString('base64url');
  assert.throws(() => decryptMfaSecret(parts.join(':'), TEST_MFA_KEY));

  // Deterministically mutate a real authTag byte (byte 0) -> MUST fail auth tag!
  const tagParts = env.split(':');
  const tagBuf = Buffer.from(tagParts[2], 'base64url');
  tagBuf[0] ^= 0xff;
  tagParts[2] = tagBuf.toString('base64url');
  assert.throws(() => decryptMfaSecret(tagParts.join(':'), TEST_MFA_KEY));

  // Mutating unused base64url trailing bit (non-canonical encoding) -> MUST also reject!
  const lastChar = env[env.length - 1];
  const nonCanonical = `${env.slice(0, -1)}${lastChar === 'A' ? 'B' : 'A'}`;
  assert.throws(() => decryptMfaSecret(nonCanonical, TEST_MFA_KEY));

  // Oversized envelope -> MUST reject before splitting/decoding!
  assert.throws(() => decryptMfaSecret(`v1:${'a'.repeat(1200)}:b:c`, TEST_MFA_KEY));
  assert.throws(() => decryptMfaSecret('', TEST_MFA_KEY));
  assert.throws(() => decryptMfaSecret(null, TEST_MFA_KEY));

  // Wrong key MUST fail!
  assert.throws(() => decryptMfaSecret(env, `${TEST_MFA_KEY}-different`));
});

test('generateTotpEnrollment and verifyTotpCode support standard authenticator apps with MailPulse issuer', async () => {
  const res = await generateTotpEnrollment('ops@mailpulse.internal');
  assert.equal(res.issuer, 'MailPulse');
  assert.equal(res.digits, 6);
  assert.ok(res.otpauthUri.includes('issuer=MailPulse'));
  assert.ok(res.qrCodeDataUrl.startsWith('data:image/png;base64,'));

  const liveCode = new OTPAuth.TOTP({
    issuer: 'MailPulse',
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(res.secretBase32),
  }).generate();

  assert.equal(verifyTotpCode(res.secretBase32, liveCode), true);
  assert.equal(verifyTotpCode(res.secretBase32, '000000' === liveCode ? '111111' : '000000'), false);
  assert.equal(verifyTotpCode(res.secretBase32, 'abc'), false);
});

test('generateRecoveryCodes produces 10 unique hashed single-use codes', () => {
  const { plainCodes, hashedEntries } = generateRecoveryCodes(TEST_MFA_KEY);
  assert.equal(plainCodes.length, 10);
  assert.equal(new Set(plainCodes).size, 10);
  assert.equal(hashedEntries.length, 10);
  assert.equal(hashedEntries[0].hash.includes(plainCodes[0]), false);

  const idx = findUnusedRecoveryCodeIndex(hashedEntries, plainCodes[3], TEST_MFA_KEY);
  assert.equal(idx, 3);
  hashedEntries[3].usedAt = new Date().toISOString();
  assert.equal(findUnusedRecoveryCodeIndex(hashedEntries, plainCodes[3], TEST_MFA_KEY), -1);
});

test('hashMfaChallengeToken produces deterministic SHA-256 hex digest and schema requires exactly one factor', () => {
  const h1 = hashMfaChallengeToken('raw_challenge_token_1234567890', TEST_MFA_KEY);
  const h2 = hashMfaChallengeToken('raw_challenge_token_1234567890', TEST_MFA_KEY);
  assert.equal(h1, h2);
  assert.equal(h1.length, 64);

  assert.equal(
    mfaVerifyChallengeSchema.safeParse({ challengeToken: 'x'.repeat(30), code: '123456' }).success,
    true,
  );
  assert.equal(
    mfaVerifyChallengeSchema.safeParse({
      challengeToken: 'x'.repeat(30),
      code: '123456',
      recoveryCode: 'ABCD-EFGH-IJKL',
    }).success,
    false,
  );
  assert.equal(
    mfaVerifyChallengeSchema.safeParse({ challengeToken: 'x'.repeat(30) }).success,
    false,
  );
});
