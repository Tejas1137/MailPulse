'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

const {
  resolvePlatformJwtSecret,
  redactSensitiveObject,
  sanitizePlatformErrorText,
  timingSafeEqualStrings,
  PLATFORM_JWT_ISSUER,
  PLATFORM_JWT_AUDIENCE,
} = require('../dist/modules/super-admin/super-admin.constants');
const {
  adminActionReasonSchema,
  superAdminLoginSchema,
} = require('../dist/modules/super-admin/super-admin.schemas');
const {
  SuperAdminAuthGuard,
} = require('../dist/modules/super-admin/super-admin-auth.guard');
const {
  SuperAdminPermissionsGuard,
} = require('../dist/modules/super-admin/super-admin-permissions.guard');

test('resolvePlatformJwtSecret derives domain-separated secret distinct from customer JWT secret', () => {
  const customerSecret = 'super-secret-customer-jwt-key-12345';
  const cfg = {
    get: (k) => (k === 'jwt.accessSecret' ? customerSecret : undefined),
  };
  const oldEnv = process.env.PLATFORM_ADMIN_JWT_SECRET;
  delete process.env.PLATFORM_ADMIN_JWT_SECRET;
  try {
    const derived = resolvePlatformJwtSecret(cfg);
    assert.ok(derived.length >= 32);
    assert.notEqual(derived, customerSecret);
  } finally {
    if (oldEnv !== undefined) process.env.PLATFORM_ADMIN_JWT_SECRET = oldEnv;
  }
});

test('redactSensitiveObject and sanitizePlatformErrorText strip secrets and tokens', () => {
  const redacted = redactSensitiveObject({
    email: 'ops@example.com',
    passwordHash: '$argon2id$secret',
    apiKey: 'mp_live_abc',
    nested: { refreshToken: 'tok123', safeField: 'ok' },
  });
  assert.equal(redacted.email, 'ops@example.com');
  assert.equal(redacted.passwordHash, '[REDACTED]');
  assert.equal(redacted.apiKey, '[REDACTED]');
  assert.equal(redacted.nested.refreshToken, '[REDACTED]');
  assert.equal(redacted.nested.safeField, 'ok');

  const cleaned = sanitizePlatformErrorText('Failed auth Bearer abc.def.ghi and mp_live_xyz123');
  assert.equal(cleaned.includes('abc.def.ghi'), false);
  assert.equal(cleaned.includes('mp_live_xyz123'), false);
});

test('timingSafeEqualStrings works accurately', () => {
  assert.equal(timingSafeEqualStrings('csrf-token-123', 'csrf-token-123'), true);
  assert.equal(timingSafeEqualStrings('csrf-token-123', 'csrf-token-124'), false);
  assert.equal(timingSafeEqualStrings('short', 'longer'), false);
  assert.equal(timingSafeEqualStrings('', ''), false);
});

test('super-admin Zod schemas reject invalid or oversized inputs and short audit reasons', () => {
  assert.equal(superAdminLoginSchema.safeParse({ email: 'ops@example.com', password: 'secret', role: 'SUPER_ADMIN' }).success, false);
  assert.equal(adminActionReasonSchema.safeParse({ reason: 'ok' }).success, false);
  assert.equal(adminActionReasonSchema.safeParse({ reason: 'Confirmed abuse complaint spike.' }).success, true);
});

test('SuperAdminAuthGuard rejects customer JWTs even when carrying owner role', async () => {
  const customerSecret = 'customer-jwt-secret-1234567890';
  const cfg = { get: (k) => (k === 'jwt.accessSecret' ? customerSecret : undefined) };
  const customerToken = jwt.sign(
    { sub: 'u1', organizationId: 'o1', role: 'owner', sessionId: 's1' },
    customerSecret,
    { issuer: 'email-marketing-saas', audience: 'email-marketing-saas-client' },
  );

  const guard = new SuperAdminAuthGuard({ getAllAndOverride: () => false }, {}, cfg);
  const ctx = {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => ({ headers: { authorization: `Bearer ${customerToken}` } }),
    }),
  };

  await assert.rejects(() => guard.canActivate(ctx), (err) => err.status === 401);

  // Also reject platform-signed token missing tokenType='platform_admin_access'
  const platSecret = resolvePlatformJwtSecret(cfg);
  const wrongType = jwt.sign({ sub: 'a1', sessionId: 's1' }, platSecret, {
    issuer: PLATFORM_JWT_ISSUER,
    audience: PLATFORM_JWT_AUDIENCE,
  });
  const ctx2 = {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => ({ headers: { authorization: `Bearer ${wrongType}` } }),
    }),
  };
  await assert.rejects(() => guard.canActivate(ctx2), (err) => err.status === 401);
});

test('SuperAdminPermissionsGuard enforces platform RBAC independently', () => {
  const makeCtx = (perms) => ({
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({ getRequest: () => ({ platformAdmin: { permissions: perms } }) }),
  });

  const guard = new SuperAdminPermissionsGuard({
    getAllAndOverride: () => ['organizations.manage'],
  });
  assert.equal(guard.canActivate(makeCtx(['organizations.manage'])), true);
  assert.throws(() => guard.canActivate(makeCtx(['organizations.view'])), (err) => err.status === 403);
});
