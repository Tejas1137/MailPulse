'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const express = require('express');
const http = require('node:http');

const {
  ALLOWED_CORS_HEADERS,
  isSwaggerEnabled,
  isSwaggerPath,
  resolveCorsOrigins,
  resolveTrustProxy,
} = require('../dist/config/security-http.util');
const { validateEnv } = require('../dist/config/env.validation');
const {
  RedisThrottlerStorage,
  validateThrottleArgs,
} = require('../dist/common/rate-limit/redis-throttler.storage');

const VALID_PROD_BASE = {
  NODE_ENV: 'production',
  FRONTEND_URL: 'https://app.mailpulse.io',
  DATABASE_URL: 'mysql://mail_prod_user:K9xP2mQ7rT4vW8zB1cD@db.internal:3306/mailpulse',
  JWT_ACCESS_SECRET: 'J9mK2pL5qR8sT1vW4xY7zA0bC3dE6fG9hI2jK5',
  JWT_REFRESH_SECRET: 'Q4wE7rT0yU3iO6pA9sD2fG5hJ8kL1zX4cV7bN0',
  TOKEN_HASH_SECRET: 'M6nB9vC2xZ5lK8jH1gF4dS7aP0oI3uY6tR9eW2',
};

test('CORS allows all required headers and enforces strict production FRONTEND_URL validation', () => {
  for (const h of [
    'Content-Type',
    'Authorization',
    'X-Requested-With',
    'X-Platform-CSRF',
    'X-API-Key',
    'Idempotency-Key',
  ]) {
    assert.ok(ALLOWED_CORS_HEADERS.includes(h), `Missing CORS header: ${h}`);
  }

  // Valid comma-separated HTTPS origins in production
  assert.deepEqual(
    resolveCorsOrigins('https://app.mailpulse.io, https://admin.mailpulse.io', 'production'),
    ['https://app.mailpulse.io', 'https://admin.mailpulse.io'],
  );

  // Empty, missing, wildcard, HTTP, trailing slash, path, query, hash, credentials rejected in production
  for (const bad of [
    undefined,
    '',
    '   ',
    '*',
    'https://*.mailpulse.io',
    'http://app.mailpulse.io',
    'https://app.mailpulse.io/',
    'https://app.mailpulse.io/app',
    'https://app.mailpulse.io?foo=1',
    'https://app.mailpulse.io#frag',
    'https://user:pass@app.mailpulse.io',
    'not-a-url',
  ]) {
    assert.throws(
      () => resolveCorsOrigins(bad, 'production'),
      `Expected production FRONTEND_URL=${String(bad)} to be rejected`,
    );
  }

  // Dev preserves local URLs and strips wildcards
  assert.deepEqual(resolveCorsOrigins(undefined, 'development'), ['http://localhost:3000']);
  assert.deepEqual(resolveCorsOrigins('http://localhost:3000,*', 'development'), [
    'http://localhost:3000',
  ]);
});

test('Swagger matches Zod boolean parsing (0/1/true/false) and allowlists dev/test defaults', () => {
  assert.equal(isSwaggerEnabled('development', undefined), true);
  assert.equal(isSwaggerEnabled('test', undefined), true);
  assert.equal(isSwaggerEnabled('production', undefined), false);
  assert.equal(isSwaggerEnabled('staging', undefined), false);
  assert.equal(isSwaggerEnabled('unknown', undefined), false);

  assert.equal(isSwaggerEnabled('development', '0'), false);
  assert.equal(isSwaggerEnabled('development', 'false'), false);
  assert.equal(isSwaggerEnabled('development', '1'), true);
  assert.equal(isSwaggerEnabled('production', '0'), false);
  assert.equal(isSwaggerEnabled('production', 'false'), false);
  assert.equal(isSwaggerEnabled('production', '1'), true);
  assert.equal(isSwaggerEnabled('production', 'true'), true);

  assert.equal(isSwaggerPath('/api/docs'), true);
  assert.equal(isSwaggerPath('/api/docs/'), true);
  assert.equal(isSwaggerPath('/api/docs/swagger-ui.css'), true);
  assert.equal(isSwaggerPath('/api/docs-json'), true);
  assert.equal(isSwaggerPath('/api/docs-yaml'), true);
  assert.equal(isSwaggerPath('/api/docs-other'), false);
  assert.equal(isSwaggerPath('/api/v1/health'), false);
});

test('TRUST_PROXY rejects unbounded true and invalid entries; Express req.ip honors configured hop count only', async () => {
  assert.equal(resolveTrustProxy(undefined), false);
  assert.equal(resolveTrustProxy(''), false);
  assert.equal(resolveTrustProxy('false'), false);
  assert.equal(resolveTrustProxy('0'), false);
  assert.equal(resolveTrustProxy('1'), 1);
  assert.equal(resolveTrustProxy('2'), 2);
  assert.equal(resolveTrustProxy('loopback'), 'loopback');
  assert.equal(resolveTrustProxy('10.0.0.1'), '10.0.0.1');
  assert.deepEqual(resolveTrustProxy('10.0.0.0/8, 172.16.0.0/12'), [
    '10.0.0.0/8',
    '172.16.0.0/12',
  ]);

  for (const bad of ['true', 'TRUE', '11', '-1', 'invalid-host', '999.999.999.999', '10.0.0.0/33']) {
    assert.throws(() => resolveTrustProxy(bad), `Expected TRUST_PROXY="${bad}" to throw`);
  }

  // Real Express req.ip check: direct (false) ignores spoofed X-Forwarded-For; hop count (1) extracts client IP behind 1 proxy
  async function getSeenIp(trustProxyVal, xff) {
    const app = express();
    app.set('trust proxy', trustProxyVal);
    app.get('/ip', (req, res) => res.json({ ip: req.ip }));
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    try {
      const res = await fetch(`http://127.0.0.1:${port}/ip`, {
        headers: xff ? { 'X-Forwarded-For': xff } : {},
      });
      return (await res.json()).ip;
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  }

  const directIp = await getSeenIp(false, '203.0.113.99');
  assert.equal(directIp, '127.0.0.1');

  const behindOneProxy = await getSeenIp(1, '198.51.100.7, 203.0.113.42');
  assert.equal(behindOneProxy, '203.0.113.42');
});

test('validateEnv enforces production secret hygiene, reuse prevention, MySQL URL, and gated SMTP/Redis rules', () => {
  // Dev stays backward compatible
  assert.equal(validateEnv({ NODE_ENV: 'development' }).NODE_ENV, 'development');

  // Valid production env passes (SMTP disabled, loopback Redis)
  assert.equal(validateEnv(VALID_PROD_BASE).NODE_ENV, 'production');

  // Empty FRONTEND_URL rejected in prod
  assert.throws(() => validateEnv({ ...VALID_PROD_BASE, FRONTEND_URL: '' }));
  assert.throws(() => validateEnv({ ...VALID_PROD_BASE, FRONTEND_URL: 'http://app.mailpulse.io' }));

  // Placeholder and repeated-char weak secrets rejected
  assert.throws(() =>
    validateEnv({ ...VALID_PROD_BASE, JWT_ACCESS_SECRET: 'replace_with_a_long_random_secret_123456' }),
  );
  assert.throws(() =>
    validateEnv({ ...VALID_PROD_BASE, JWT_ACCESS_SECRET: 'changeme-secret-that-is-very-long-12345' }),
  );
  assert.throws(() =>
    validateEnv({ ...VALID_PROD_BASE, JWT_ACCESS_SECRET: 'a'.repeat(48) }),
  );

  // Valid mysql:// URL passes scheme validation
  assert.equal(
    validateEnv({
      ...VALID_PROD_BASE,
      DATABASE_URL: 'mysql://mail_user:Str0ngPass987@localhost:3306/mailpulse',
    }).NODE_ENV,
    'production',
  );

  // mysqls://, unsupported protocols, malformed URLs, and default example DATABASE_URL rejected
  assert.throws(
    () =>
      validateEnv({
        ...VALID_PROD_BASE,
        DATABASE_URL: 'mysqls://mail_user:Str0ngPass987@localhost:3306/mailpulse',
      }),
    /only mysql:\/\/ is supported/i,
  );
  assert.throws(
    () =>
      validateEnv({
        ...VALID_PROD_BASE,
        DATABASE_URL: 'postgresql://u:p@db:5432/mail',
      }),
    /only mysql:\/\/ is supported/i,
  );
  assert.throws(() =>
    validateEnv({ ...VALID_PROD_BASE, DATABASE_URL: 'postgres://u:p@db:5432/mail' }),
  );
  assert.throws(() =>
    validateEnv({ ...VALID_PROD_BASE, DATABASE_URL: 'not-a-valid-db-url' }),
  );
  assert.throws(() =>
    validateEnv({
      ...VALID_PROD_BASE,
      DATABASE_URL: 'mysql://email_saas_user:email_saas_password@db:3306/mail',
    }),
  );

  // Secret reuse rejected
  assert.throws(() =>
    validateEnv({
      ...VALID_PROD_BASE,
      JWT_REFRESH_SECRET: VALID_PROD_BASE.JWT_ACCESS_SECRET,
    }),
  );
  assert.throws(() =>
    validateEnv({
      ...VALID_PROD_BASE,
      PLATFORM_ADMIN_JWT_SECRET: VALID_PROD_BASE.TOKEN_HASH_SECRET,
    }),
  );

  // PLATFORM_ADMIN_JWT_SECRET minimum 32 chars
  assert.throws(() =>
    validateEnv({
      ...VALID_PROD_BASE,
      PLATFORM_ADMIN_JWT_SECRET: 'X1y2Z3a4B5c6D7e8F9g0H1i2J3k4',
    }),
  );

  // Non-loopback Redis requires REDIS_PASSWORD in production
  assert.throws(() =>
    validateEnv({ ...VALID_PROD_BASE, REDIS_HOST: 'redis.internal', REDIS_PASSWORD: '' }),
  );
  assert.equal(
    validateEnv({
      ...VALID_PROD_BASE,
      REDIS_HOST: 'redis.internal',
      REDIS_PASSWORD: 'R9sT2uV5wX8yZ1aB4cD7eF0gH3',
    }).NODE_ENV,
    'production',
  );

  // SMTP_ENABLED=true requires SMTP_HOST, SMTP_FROM_EMAIL, UNSUBSCRIBE_TOKEN_SECRET, TRACKING_TOKEN_SECRET
  assert.throws(() => validateEnv({ ...VALID_PROD_BASE, SMTP_ENABLED: 'true' }));
  assert.equal(
    validateEnv({
      ...VALID_PROD_BASE,
      SMTP_ENABLED: 'true',
      SMTP_HOST: 'smtp.mailpulse.io',
      SMTP_FROM_EMAIL: 'noreply@mailpulse.io',
      UNSUBSCRIBE_TOKEN_SECRET: 'U7vW0xY3zA6bC9dE2fG5hI8jK1lM4nO7pQ0rS3',
      TRACKING_TOKEN_SECRET: 'T5uV8wX1yZ4aB7cD0eF3gH6iJ9kL2mN5oP8qR1',
    }).SMTP_ENABLED,
    true,
  );
});

test('validateThrottleArgs strictly rejects invalid, negative, NaN, and Infinite values while preserving limit=0 and blockDuration=0', () => {
  assert.deepEqual(validateThrottleArgs(60000, 0, 0), {
    ttlMs: 60000,
    limit: 0,
    blockDurationMs: 0,
  });
  assert.deepEqual(validateThrottleArgs(undefined, undefined, undefined), {
    ttlMs: 60000,
    limit: 120,
    blockDurationMs: 60000,
  });

  for (const args of [
    [0, 10, 1000],
    [-100, 10, 1000],
    [Number.NaN, 10, 1000],
    [Number.POSITIVE_INFINITY, 10, 1000],
    [60000, -1, 1000],
    [60000, 1.5, 1000],
    [60000, Number.NaN, 1000],
    [60000, 10, -1],
    [60000, 10, Number.POSITIVE_INFINITY],
  ]) {
    assert.throws(() => validateThrottleArgs(...args), `Expected invalid args ${JSON.stringify(args)} to throw`);
  }
});

test('RedisThrottlerStorage enforces fail-closed 503 for requireDistributed, tracks reconnect events, and shuts down cleanly', async () => {
  const emitter = new EventEmitter();
  let quitCalls = 0;
  emitter.status = 'ready';
  emitter.eval = async () => [1, 59500, 0, 0];
  emitter.quit = async () => {
    quitCalls += 1;
    emitter.status = 'end';
  };
  emitter.disconnect = () => {
    emitter.status = 'end';
  };

  const storage = new RedisThrottlerStorage({ redisClient: emitter, redisReady: true });
  storage._ownsClient = true;
  storage._bindRedisEvents(emitter);

  assert.equal(storage.isDistributedAvailable(), true);
  const ok = await storage.increment('ip1', 60000, 5, 10000, 'default', { requireDistributed: true });
  assert.equal(ok.totalHits, 1);

  // Simulate Redis disconnect -> error/reconnecting/close events
  emitter.emit('error', Object.assign(new Error('conn lost'), { code: 'ECONNRESET' }));
  assert.equal(storage.isDistributedAvailable(), false);
  emitter.emit('reconnecting');
  assert.equal(storage.isDistributedAvailable(), false);

  // Sensitive route MUST fail closed with HTTP 503 (RATE_LIMIT_UNAVAILABLE)
  await assert.rejects(
    () => storage.increment('ip1', 60000, 5, 10000, 'auth', { requireDistributed: true }),
    (err) => err.status === 503 && err.getResponse()?.code === 'RATE_LIMIT_UNAVAILABLE',
  );

  // Non-sensitive route explicitly uses local fallback without crashing
  const fb = await storage.increment('ip2', 60000, 0, 0, 'public', { requireDistributed: false });
  assert.equal(fb.isBlocked, true);

  // Simulate reconnect -> distributed mode restored automatically
  emitter.emit('ready');
  assert.equal(storage.isDistributedAvailable(), true);
  const restored = await storage.increment('ip1', 60000, 5, 10000, 'default', { requireDistributed: true });
  assert.equal(restored.totalHits, 1);

  // Verify fallback.onApplicationShutdown() is called + quit() runs exactly once (idempotent)
  let fallbackShutdownCalls = 0;
  const origShutdown = storage.fallback.onApplicationShutdown.bind(storage.fallback);
  storage.fallback.onApplicationShutdown = () => {
    fallbackShutdownCalls += 1;
    origShutdown();
  };

  await storage.onModuleDestroy();
  await storage.onModuleDestroy();
  assert.equal(fallbackShutdownCalls, 1);
  assert.equal(quitCalls, 1);
  assert.equal(storage.isDistributedAvailable(), false);
});
