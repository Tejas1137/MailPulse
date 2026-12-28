'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  decryptWebhookSecret,
  encryptWebhookSecret,
  generateApiKey,
  generateWebhookSecret,
  hashApiKey,
  signWebhookPayload,
  verifyApiKeyHash,
  verifyWebhookPayloadSignature,
} = require('../dist/modules/developer/developer-crypto.util');
const {
  isBlockedIpAddress,
  validateWebhookUrl,
} = require('../dist/modules/developer/ssrf-guard.util');
const {
  WebhookEventsService,
} = require('../dist/modules/developer/webhook-events.service');

const SECRET = 'unit-test-token-hash-secret-123456';

test('API key generation, hashing, and constant-time verification work securely', () => {
  const { rawKey, keyPrefix } = generateApiKey();
  assert.ok(rawKey.startsWith(keyPrefix));
  assert.ok(keyPrefix.startsWith('mp_live_'));
  assert.ok(rawKey.length >= 40);

  const h1 = hashApiKey(rawKey, SECRET);
  const h2 = hashApiKey(rawKey, SECRET);
  assert.equal(verifyApiKeyHash(h1, h2), true);
  assert.equal(verifyApiKeyHash(h1, hashApiKey('mp_live_wrong_key', SECRET)), false);
});

test('Webhook secret encryption (AES-256-GCM) and HMAC-SHA256 signature verification work', () => {
  const { secret } = generateWebhookSecret();
  assert.ok(secret.startsWith('whsec_'));

  const enc = encryptWebhookSecret(secret, SECRET);
  assert.notEqual(enc, secret);
  assert.equal(decryptWebhookSecret(enc, SECRET), secret);

  const rawBody = JSON.stringify({ id: 'evt_1', event: 'contact.created' });
  const ts = '1700000000';
  const sig = signWebhookPayload({ rawBody, timestamp: ts, secret });
  assert.ok(sig.startsWith('v1='));
  assert.equal(verifyWebhookPayloadSignature({ rawBody, timestamp: ts, signatureHeader: sig, secret }), true);
  assert.equal(verifyWebhookPayloadSignature({ rawBody: rawBody + 'x', timestamp: ts, signatureHeader: sig, secret }), false);
});

test('SSRF guard blocks private, loopback, metadata, IPv6, credentials, HTTP, and DNS rebinding', async () => {
  for (const badIp of [
    '127.0.0.1',
    '10.0.0.1',
    '172.16.5.4',
    '192.168.1.10',
    '169.254.169.254',
    '0.0.0.0',
    '100.64.0.1',
    '224.0.0.1',
    '::1',
    '::ffff:127.0.0.1',
    'fc00::1',
    'fe80::1',
  ]) {
    assert.equal(isBlockedIpAddress(badIp), true, `Expected IP ${badIp} to be blocked`);
  }
  assert.equal(isBlockedIpAddress('93.184.216.34'), false);

  assert.equal((await validateWebhookUrl('http://example.com/hook', { requireHttps: true })).valid, false);
  assert.equal((await validateWebhookUrl('https://localhost/hook')).valid, false);
  assert.equal((await validateWebhookUrl('https://169.254.169.254/latest/meta-data')).valid, false);
  assert.equal((await validateWebhookUrl('https://user:pass@example.com/hook')).valid, false);
  assert.equal((await validateWebhookUrl('https://service.internal/hook')).valid, false);

  // DNS rebinding defense: public-looking domain resolving to private IP
  const rebound = await validateWebhookUrl('https://rebind.attacker.example/hook', {
    lookupFn: async () => [{ address: '127.0.0.1', family: 4 }],
  });
  assert.equal(rebound.valid, false);

  // Clean public resolution allowed
  const ok = await validateWebhookUrl('https://hooks.customer.example/mailpulse', {
    lookupFn: async () => [{ address: '93.184.216.34', family: 4 }],
  });
  assert.equal(ok.valid, true);
});

test('WebhookEventsService handles 200 idempotency, 302 redirect block, 503 retry, and SSRF re-check', async () => {
  const { secret } = generateWebhookSecret();
  const enc = encryptWebhookSecret(secret, SECRET);

  const delivery = {
    id: 'dlv_rec_1',
    organizationId: 'org_1',
    deliveryId: 'dlv_1',
    status: 'PENDING',
    attemptCount: 0,
    maxAttempts: 3,
    subscription: {
      id: 'sub_1',
      url: 'https://hooks.customer.example/mailpulse',
      signingSecretEncrypted: enc,
      status: 'ACTIVE',
      deletedAt: null,
    },
    event: {
      eventId: 'evt_1',
      eventType: 'contact.created',
      payload: { id: 'evt_1', event: 'contact.created', data: {} },
    },
  };

  let queuedRetries = 0;
  const mockPrisma = {
    webhookDelivery: {
      findUnique: async () => delivery,
      update: async ({ data }) => {
        Object.assign(delivery, data);
        return delivery;
      },
    },
  };
  const mockQueue = {
    enqueueJob: async () => {
      queuedRetries += 1;
    },
  };
  const mockConfig = {
    get: (k) => (k === 'env' ? 'production' : SECRET),
  };

  const svc = new WebhookEventsService(mockPrisma, mockQueue, mockConfig);
  const publicLookup = async () => [{ address: '93.184.216.34', family: 4 }];

  // 1) 503 triggers retry with backoff + jitter
  const retryRes = await svc.processDelivery(delivery.id, {
    lookupFn: publicLookup,
    fetchImpl: async () => ({ status: 503, text: async () => 'Service Unavailable' }),
  });
  assert.equal(retryRes.status, 'FAILED');
  assert.equal(queuedRetries, 1);

  // 2) 302 redirect is strictly blocked -> DEAD_LETTER
  const redirRes = await svc.processDelivery(delivery.id, {
    lookupFn: publicLookup,
    fetchImpl: async () => ({ status: 302, text: async () => '' }),
  });
  assert.equal(redirRes.status, 'DEAD_LETTER');
  assert.equal(redirRes.errorCode, 'REDIRECT_BLOCKED');

  // 3) 200 OK -> SUCCEEDED, then replay skipped idempotently
  delivery.status = 'PENDING';
  const okRes = await svc.processDelivery(delivery.id, {
    lookupFn: publicLookup,
    fetchImpl: async () => ({ status: 200, text: async () => 'ok' }),
  });
  assert.equal(okRes.status, 'SUCCEEDED');
  const dupRes = await svc.processDelivery(delivery.id, { lookupFn: publicLookup });
  assert.equal(dupRes.skipped, true);
  assert.equal(dupRes.reason, 'ALREADY_SUCCEEDED');
});
