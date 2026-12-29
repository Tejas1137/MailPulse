'use strict';

const assert = require('assert');
const {
  classifyBounceType,
  decryptTrackingToken,
  encryptTrackingToken,
  injectOpenPixelHtml,
  isSafeHttpUrl,
  rewriteTrackableLinksHtml,
} = require('../dist/modules/campaigns/tracking-token.util');

async function run() {
  const secret = 'phase10c-tracking-unit-secret-0123456789';

  // 1. Encrypted AES-256-GCM tracking tokens hide internal IDs & reject tampering
  const payload = {
    t: 'c',
    o: '11111111-1111-4111-8111-111111111111',
    c: '22222222-2222-4222-8222-222222222222',
    r: '33333333-3333-4333-8333-333333333333',
    l: 'shortCodeAbc123',
  };
  const token = encryptTrackingToken(payload, secret);
  assert(!token.includes('11111111'), 'Token must NOT expose readable org ID');
  assert(!token.includes('22222222'), 'Token must NOT expose readable campaign ID');
  assert(!token.includes('shortCodeAbc123'), 'Token must NOT expose link shortCode');
  assert.deepStrictEqual(decryptTrackingToken(token, secret), payload);
  // Deterministically flip a real ciphertext byte -> MUST fail GCM auth tag!
  const tokenBuf = Buffer.from(token, 'base64url');
  tokenBuf[tokenBuf.length - 1] ^= 0xff;
  assert.strictEqual(decryptTrackingToken(tokenBuf.toString('base64url'), secret), null);
  // Deterministically flip an authTag byte (offset 12) -> MUST fail GCM auth tag!
  const tagBuf = Buffer.from(token, 'base64url');
  tagBuf[12] ^= 0xff;
  assert.strictEqual(decryptTrackingToken(tagBuf.toString('base64url'), secret), null);
  // Mutating unused base64url trailing bit (non-canonical encoding) -> MUST reject!
  const lastChar = token[token.length - 1];
  const nonCanonicalToken = `${token.slice(0, -1)}${lastChar === 'A' ? 'B' : 'A'}`;
  assert.strictEqual(decryptTrackingToken(nonCanonicalToken, secret), null);
  assert.strictEqual(decryptTrackingToken(token, 'wrong-secret-0123456789abcdef'), null);

  // 2. Safe redirect URL validation blocks open redirects & dangerous schemes
  assert.strictEqual(isSafeHttpUrl('https://mailpulse.example.com/offer?id=1'), true);
  assert.strictEqual(isSafeHttpUrl('http://example.com'), true);
  assert.strictEqual(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.strictEqual(isSafeHttpUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.strictEqual(isSafeHttpUrl('vbscript:msgbox(1)'), false);
  assert.strictEqual(isSafeHttpUrl('ftp://files.example.com/a'), false);
  assert.strictEqual(isSafeHttpUrl('//evil.example.com'), false);
  assert.strictEqual(isSafeHttpUrl('https://ok.com/\r\nX-Injected: 1'), false);

  // 3. Bounce classification
  assert.strictEqual(classifyBounceType('hard', null), 'HARD_BOUNCE');
  assert.strictEqual(classifyBounceType('permanent', null), 'HARD_BOUNCE');
  assert.strictEqual(classifyBounceType('soft', null), 'SOFT_BOUNCE');
  assert.strictEqual(classifyBounceType('transient', null), 'SOFT_BOUNCE');
  assert.strictEqual(classifyBounceType(null, 550), 'HARD_BOUNCE');
  assert.strictEqual(classifyBounceType(null, 452), 'SOFT_BOUNCE');
  assert.strictEqual(classifyBounceType(null, null), 'UNKNOWN_BOUNCE');

  // 4. Link rewriter skips unsubscribe links, mailto:, tel:, and anchors
  const rawHtml =
    '<html><body>' +
    '<a href="https://example.com/product">Product</a>' +
    '<a href="https://app.example.com/unsubscribe/tok">Unsubscribe</a>' +
    '<a href="mailto:hi@example.com">Mail</a>' +
    '<a href="#top">Top</a>' +
    '</body></html>';
  const rewrittenUrls = [];
  const rewritten = await rewriteTrackableLinksHtml(rawHtml, {
    createTrackingUrl: async (url) => {
      rewrittenUrls.push(url);
      return `https://track.example.com/click/enc-${rewrittenUrls.length}`;
    },
  });
  assert.deepStrictEqual(rewrittenUrls, ['https://example.com/product']);
  assert(rewritten.includes('https://track.example.com/click/enc-1'));
  assert(rewritten.includes('https://app.example.com/unsubscribe/tok'));
  assert(rewritten.includes('mailto:hi@example.com'));

  // 5. Open pixel injected safely before </body>
  const withPixel = injectOpenPixelHtml(rewritten, 'https://track.example.com/open/tok123');
  assert(withPixel.includes('<img src="https://track.example.com/open/tok123"'));
  assert(withPixel.indexOf('tok123') < withPixel.indexOf('</body>'));

  console.log('TRACKING_ANALYTICS_UNIT_TESTS_PASSED (5/5 GROUPS)');
}

run().catch((err) => {
  console.error('TRACKING_ANALYTICS_UNIT_TEST_FAILED:', err.message || err);
  process.exit(1);
});
