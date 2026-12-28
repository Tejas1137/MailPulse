'use strict';

const assert = require('assert');
const crypto = require('crypto');
const {
  personalizeHtml,
  personalizeText,
} = require('../dist/modules/campaigns/personalization.util');
const {
  buildUnsubscribeHeaders,
  injectUnsubscribeFooterHtml,
  injectUnsubscribeFooterText,
  signUnsubscribeToken,
  verifyUnsubscribeToken,
  verifyWebhookSignature,
} = require('../dist/modules/campaigns/unsubscribe-token.util');
const {
  classifySmtpError,
  SmtpTransportService,
} = require('../dist/modules/campaigns/smtp-transport.service');
const {
  convertLocalDateTimeToUtc,
} = require('../dist/modules/campaigns/campaign-sending.service');

async function run() {
  // 1. Personalization escapes XSS in HTML, handles unknown vars, strips CRLF in subjects
  const htmlOut = personalizeHtml(
    '<p>Hi {{first_name}} at {{company}} {{unknown_var}}</p>',
    { firstName: '<script>alert(1)</script>', company: 'A&B "Corp"' },
  );
  assert(!htmlOut.includes('<script>'), 'HTML merge variable must escape script tags');
  assert(htmlOut.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert(htmlOut.includes('A&amp;B &quot;Corp&quot;'));
  assert(!htmlOut.includes('unknown_var'));

  const subjOut = personalizeText('Hello {{first_name}}\r\nBcc: evil@x.com', { firstName: 'Aarav' }, { singleLine: true });
  assert(!subjOut.includes('\r') && !subjOut.includes('\n'), 'Single-line subject must strip CRLF');

  // 2. Signed unsubscribe token + tampering rejection + headers + footers + webhook signature
  const secret = 'unit-test-unsub-signing-secret-123456';
  const token = signUnsubscribeToken(
    { organizationId: 'org-1', campaignId: 'camp-1', email: 'Alice@Example.com' },
    secret,
  );
  const verified = verifyUnsubscribeToken(token, secret);
  assert.strictEqual(verified.organizationId, 'org-1');
  assert.strictEqual(verified.campaignId, 'camp-1');
  assert.strictEqual(verified.email, 'alice@example.com');
  assert.strictEqual(verifyUnsubscribeToken(token + 'x', secret), null, 'Tampered token must fail');
  assert.strictEqual(verifyUnsubscribeToken(token, 'wrong-secret-0123456789'), null);

  const hdrs = buildUnsubscribeHeaders({
    oneClickApiUrl: 'https://api.example.com/unsub/tok',
    webUnsubscribeUrl: 'https://app.example.com/unsub/tok',
  });
  assert(hdrs['List-Unsubscribe'].includes('https://api.example.com/unsub/tok'));
  assert.strictEqual(hdrs['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');

  const withFooterHtml = injectUnsubscribeFooterHtml('<html><body><p>Hi</p></body></html>', 'https://app.example.com/unsub/tok');
  assert(withFooterHtml.includes('Unsubscribe') && withFooterHtml.indexOf('Unsubscribe') < withFooterHtml.indexOf('</body>'));
  const withFooterTxt = injectUnsubscribeFooterText('Hello', 'https://app.example.com/unsub/tok');
  assert(withFooterTxt.includes('https://app.example.com/unsub/tok'));

  const payload = { eventType: 'BOUNCED', email: 'a@b.com' };
  const sig = crypto.createHmac('sha256', secret).update(JSON.stringify(payload)).digest('hex');
  assert.strictEqual(verifyWebhookSignature(payload, sig, secret), true);
  assert.strictEqual(verifyWebhookSignature(payload, 'bad', secret), false);

  // 3. Timezone & DST conversion
  const istUtc = convertLocalDateTimeToUtc('2026-12-30T15:30', 'Asia/Kolkata');
  assert.strictEqual(istUtc.toISOString(), '2026-12-30T10:00:00.000Z');
  const nyWinter = convertLocalDateTimeToUtc('2026-01-15T10:00', 'America/New_York');
  assert.strictEqual(nyWinter.toISOString(), '2026-01-15T15:00:00.000Z');
  const nySummer = convertLocalDateTimeToUtc('2026-07-15T10:00', 'America/New_York');
  assert.strictEqual(nySummer.toISOString(), '2026-07-15T14:00:00.000Z');

  // 4. SMTP error classification safety
  assert.strictEqual(classifySmtpError({ responseCode: 535 }).category, 'AUTH');
  assert.strictEqual(classifySmtpError({ responseCode: 535 }).retryable, false);
  assert.strictEqual(classifySmtpError({ responseCode: 550 }).category, 'PERMANENT');
  assert.strictEqual(classifySmtpError({ responseCode: 550 }).retryable, false);
  assert.strictEqual(classifySmtpError({ responseCode: 421 }).category, 'TEMPORARY');
  assert.strictEqual(classifySmtpError({ responseCode: 421 }).retryable, true);
  assert.strictEqual(classifySmtpError({ code: 'ETIMEDOUT', command: 'DATA' }).category, 'AMBIGUOUS');
  assert.strictEqual(classifySmtpError({ code: 'ETIMEDOUT', command: 'DATA' }).retryable, false);
  assert.strictEqual(classifySmtpError({ code: 'ECONNREFUSED' }).category, 'TEMPORARY');

  // 5. SMTP disabled by default blocks sending & never exposes password
  const smtp = new SmtpTransportService({
    get: (key) => ({
      'smtp.enabled': false,
      'smtp.host': 'mail.internal',
      'smtp.port': 587,
      'smtp.user': 'sender',
      'smtp.password': 'TOP_SECRET_SMTP_PASS',
    })[key],
  });
  const safeSummary = smtp.getSafeConfigSummary();
  assert(!JSON.stringify(safeSummary).includes('TOP_SECRET_SMTP_PASS'));
  assert(!JSON.stringify(safeSummary).includes('sender'));
  assert.strictEqual(smtp.isSendingAllowed(), false);
  const statusRes = await smtp.verifyConnectivity();
  assert.strictEqual(statusRes.code, 'SMTP_DISABLED');

  // 6. Mock SMTP transport works safely
  let sentCount = 0;
  smtp.setTransportForTesting({
    verify: async () => true,
    sendMail: async (msg) => {
      sentCount += 1;
      return { accepted: [msg.to], messageId: '<mock-1@mailpulse>', response: '250 OK' };
    },
  });
  const mockSend = await smtp.sendMessage({
    from: 'test@example.com',
    to: 'user@example.com',
    subject: 'Hi',
    html: '<p>Hi</p>',
  });
  assert.strictEqual(mockSend.accepted, true);
  assert.strictEqual(sentCount, 1);

  console.log('CAMPAIGN_SENDING_UNIT_TESTS_PASSED (6/6 GROUPS)');
}

run().catch((err) => {
  console.error('CAMPAIGN_SENDING_UNIT_TEST_FAILED:', err.message || err);
  process.exit(1);
});
