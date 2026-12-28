'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const {
  postWebhookPinnedIp,
  validateWebhookUrl,
} = require('../dist/modules/developer/ssrf-guard.util');
const {
  recordOutboxWebhookEvent,
} = require('../dist/modules/developer/webhook-outbox.util');
const {
  WebhookEventsService,
} = require('../dist/modules/developer/webhook-events.service');

test('validateWebhookUrl rejects mixed public + private DNS records (A/AAAA)', async () => {
  const mixed = await validateWebhookUrl('https://mixed.attacker.example/hook', {
    lookupFn: async () => [
      { address: '93.184.216.34', family: 4 },
      { address: '10.0.0.5', family: 4 },
    ],
  });
  assert.equal(mixed.valid, false);

  const mixedV6 = await validateWebhookUrl('https://mixed6.attacker.example/hook', {
    lookupFn: async () => [
      { address: '93.184.216.34', family: 4 },
      { address: 'fd00::1', family: 6 },
    ],
  });
  assert.equal(mixedV6.valid, false);
});

test('validateWebhookUrl blocks IPv4-mapped IPv6 hex-normalized, full-form, NAT64, and 6to4 bypasses', async () => {
  const bypassAttempts = [
    'https://[::ffff:127.0.0.1]/hook',
    'https://[::ffff:7f00:1]/hook',
    'https://[0:0:0:0:0:ffff:7f00:1]/hook',
    'https://[::ffff:169.254.169.254]/latest/meta-data',
    'https://[::ffff:a9fe:a9fe]/latest/meta-data',
    'https://[::ffff:10.0.0.1]/hook',
    'https://[64:ff9b::7f00:1]/hook',
    'https://[2002:7f00:1::]/hook',
  ];
  for (const url of bypassAttempts) {
    const res = await validateWebhookUrl(url, { requireHttps: true });
    assert.equal(res.valid, false, `Expected SSRF block for ${url}`);
  }

  // Confirm genuinely public IPv6 & IPv4 literals remain allowed
  const pubV4 = await validateWebhookUrl('https://93.184.216.34/hook', { requireHttps: true });
  assert.equal(pubV4.valid, true);
  const pubV6 = await validateWebhookUrl('https://[2606:2800:220:1:248:1893:25c8:1946]/hook', {
    requireHttps: true,
  });
  assert.equal(pubV6.valid, true);
});

test('postWebhookPinnedIp connects ONLY to pinnedIp (zero secondary DNS lookup) and truncates oversized responses', async () => {
  let receivedHostHeader = '';
  const server = http.createServer((req, res) => {
    receivedHostHeader = req.headers.host || '';
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('A'.repeat(5000));
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  try {
    // Even with a hostname that does NOT exist in DNS, pinning guarantees it connects
    // directly to 127.0.0.1 while preserving the original Host header!
    const res = await postWebhookPinnedIp({
      url: `http://nonexistent-rebinding-test.invalid:${port}/hook`,
      hostname: 'nonexistent-rebinding-test.invalid',
      pinnedIp: '127.0.0.1',
      family: 4,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hello: 'pinned' }),
      timeoutMs: 3000,
      maxResponseBytes: 128,
    });

    assert.equal(res.status, 200);
    assert.equal(res.connectedIp, '127.0.0.1');
    assert.equal(receivedHostHeader, `nonexistent-rebinding-test.invalid:${port}`);
    const body = await res.text();
    assert.ok(body.length <= 128, `Expected response truncated to <=128 bytes, got ${body.length}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('recordOutboxWebhookEvent skips when no subscriber, records PENDING once, and deduplicates P2002', async () => {
  const createdEvents = [];
  const mockNoSub = {
    webhookSubscription: { findMany: async () => [] },
    webhookEvent: { create: async (args) => createdEvents.push(args) },
  };
  const r0 = await recordOutboxWebhookEvent(mockNoSub, {
    organizationId: 'org1',
    eventType: 'contact.created',
    data: { contactId: 'c1' },
  });
  assert.equal(r0.recorded, false);
  assert.equal(createdEvents.length, 0);

  const seenKeys = new Set();
  const mockWithSub = {
    webhookSubscription: { findMany: async () => [{ id: 's1', events: ['contact.created'] }] },
    webhookEvent: {
      create: async ({ data }) => {
        if (seenKeys.has(data.eventId)) {
          const e = new Error('Unique constraint failed');
          e.code = 'P2002';
          throw e;
        }
        seenKeys.add(data.eventId);
        createdEvents.push(data);
        return { id: 'evt_rec_1', eventId: data.eventId };
      },
    },
  };

  const r1 = await recordOutboxWebhookEvent(mockWithSub, {
    organizationId: 'org1',
    eventType: 'contact.created',
    eventKey: 'contact.created:c1',
    data: { contactId: 'c1' },
  });
  assert.equal(r1.recorded, true);
  assert.equal(createdEvents[0].outboxStatus, 'PENDING');

  const r2 = await recordOutboxWebhookEvent(mockWithSub, {
    organizationId: 'org1',
    eventType: 'contact.created',
    eventKey: 'contact.created:c1',
    data: { contactId: 'c1' },
  });
  assert.equal(r2.duplicate, true);
  assert.equal(createdEvents.length, 1);
});

test('dispatchOutboxEventById leaves event PENDING on queue failure and avoids duplicate deliveries on retry', async () => {
  let outboxStatus = 'PENDING';
  let deliveries = [];
  let queueShouldFail = true;

  const mockPrisma = {
    webhookEvent: {
      findUnique: async () => ({ id: 'ev1', organizationId: 'org1', eventType: 'contact.created', outboxStatus }),
      update: async ({ data }) => {
        outboxStatus = data.outboxStatus;
        return { id: 'ev1', outboxStatus };
      },
    },
    webhookSubscription: {
      findMany: async () => [{ id: 'sub1', events: ['contact.created'] }],
    },
    webhookDelivery: {
      findUnique: async () => deliveries[0] || null,
      create: async ({ data }) => {
        const rec = { id: 'del1', ...data };
        deliveries.push(rec);
        return rec;
      },
    },
  };

  const mockQueue = {
    enqueueJob: async () => {
      if (queueShouldFail) throw new Error('Redis down');
      return { id: 'job1' };
    },
  };

  const svc = new WebhookEventsService(mockPrisma, mockQueue, { get: () => 'secret-1234567890' });

  // First run: queue down -> delivery created, event stays PENDING!
  const first = await svc.dispatchOutboxEventById('ev1');
  assert.equal(first.queueFailed, true);
  assert.equal(outboxStatus, 'PENDING');
  assert.equal(deliveries.length, 1);

  // Second run: queue recovered -> NO duplicate delivery created, event marked DISPATCHED!
  queueShouldFail = false;
  const second = await svc.dispatchOutboxEventById('ev1');
  assert.equal(second.queueFailed, false);
  assert.equal(deliveries.length, 1);
  assert.equal(outboxStatus, 'DISPATCHED');
});
