'use strict';

const assert = require('assert');
const { BadRequestException, UnprocessableEntityException } = require('@nestjs/common');
const {
  isPrivateOrReservedIp,
  validateSafePublicFeedUrl,
  parseAndSanitizeFeedXml,
} = require('../dist/modules/templates/rss-preview.service');

async function run() {
  // 1. Private / reserved IP blocking
  for (const ip of [
    '127.0.0.1',
    '127.0.1.1',
    '10.0.0.5',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.1.1',
    '169.254.169.254',
    '0.0.0.0',
    '100.64.0.1',
    '224.0.0.1',
    '::1',
    'fc00::1',
    'fd12::1',
    'fe80::1',
    '::ffff:127.0.0.1',
    '::ffff:169.254.169.254',
  ]) {
    assert.strictEqual(isPrivateOrReservedIp(ip), true, `Expected ${ip} to be blocked`);
  }
  assert.strictEqual(isPrivateOrReservedIp('93.184.216.34'), false);
  assert.strictEqual(isPrivateOrReservedIp('8.8.8.8'), false);

  // 2. URL validation blocks localhost, credentials, non-http schemes, private DNS resolution
  await assert.rejects(() => validateSafePublicFeedUrl('http://localhost/feed.xml'), BadRequestException);
  await assert.rejects(() => validateSafePublicFeedUrl('http://127.0.0.1:8080/rss'), BadRequestException);
  await assert.rejects(() => validateSafePublicFeedUrl('http://169.254.169.254/latest/meta-data/'), BadRequestException);
  await assert.rejects(() => validateSafePublicFeedUrl('file:///etc/passwd'), BadRequestException);
  await assert.rejects(() => validateSafePublicFeedUrl('javascript:alert(1)'), BadRequestException);
  await assert.rejects(() => validateSafePublicFeedUrl('https://user:pass@example.com/feed.xml'), BadRequestException);
  await assert.rejects(() => validateSafePublicFeedUrl('http://internal.local/rss'), BadRequestException);
  await assert.rejects(
    () => validateSafePublicFeedUrl('https://evil.example/rss', async () => [{ address: '10.0.0.8', family: 4 }]),
    BadRequestException,
  );
  const okUrl = await validateSafePublicFeedUrl('https://blog.example.com/feed.xml', async () => [
    { address: '93.184.216.34', family: 4 },
  ]);
  assert.strictEqual(okUrl, 'https://blog.example.com/feed.xml');

  // 3. Malicious XML declarations (XXE / DOCTYPE / ENTITY) rejected
  assert.throws(
    () => parseAndSanitizeFeedXml('<!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><rss><channel></channel></rss>', okUrl),
    BadRequestException,
  );

  // 4. Oversized feed rejected (> 512 KB)
  const huge = `<rss><channel><title>${'a'.repeat(520 * 1024)}</title></channel></rss>`;
  assert.throws(() => parseAndSanitizeFeedXml(huge, okUrl), BadRequestException);

  // 5. Invalid non-feed HTML rejected
  assert.throws(() => parseAndSanitizeFeedXml('<html><body>Not a feed</body></html>', okUrl), UnprocessableEntityException);

  // 6. RSS 2.0 parsed & XSS stripped safely
  const rssXml = `<?xml version="1.0"?>
  <rss version="2.0">
    <channel>
      <title><![CDATA[MailPulse <script>alert(1)</script>Blog]]></title>
      <description><![CDATA[Latest <b>updates</b> &amp; news]]></description>
      <item>
        <title><![CDATA[Launch Post <img src=x onerror=alert(1)>]]></title>
        <description><![CDATA[<p>Read our <script>evil()</script>guide.</p><img src="https://cdn.example.com/hero.jpg" />]]></description>
        <link>https://blog.example.com/launch</link>
        <pubDate>Mon, 27 Dec 2026 10:00:00 GMT</pubDate>
      </item>
      <item>
        <title>Bad Link Item</title>
        <link>javascript:alert(2)</link>
      </item>
    </channel>
  </rss>`;
  const parsedRss = parseAndSanitizeFeedXml(rssXml, okUrl);
  assert(!parsedRss.feedTitle.toLowerCase().includes('<script'));
  assert.strictEqual(parsedRss.items.length, 2);
  assert(!parsedRss.items[0].title.toLowerCase().includes('<img'));
  assert(!parsedRss.items[0].excerpt.toLowerCase().includes('<script'));
  assert.strictEqual(parsedRss.items[0].link, 'https://blog.example.com/launch');
  assert.strictEqual(parsedRss.items[0].imageUrl, 'https://cdn.example.com/hero.jpg');
  assert(parsedRss.items[0].publishedAt);
  assert.strictEqual(parsedRss.items[1].link, null, 'javascript: link must be rejected');

  // 7. Atom feed parsed cleanly
  const atomXml = `<feed xmlns="http://www.w3.org/2005/Atom">
    <title>Atom Updates</title>
    <subtitle>Weekly notes</subtitle>
    <entry>
      <title>Entry One</title>
      <summary>Short summary here.</summary>
      <link href="https://example.com/entry-1" />
      <updated>2026-12-27T12:00:00Z</updated>
    </entry>
  </feed>`;
  const parsedAtom = parseAndSanitizeFeedXml(atomXml, okUrl);
  assert.strictEqual(parsedAtom.feedTitle, 'Atom Updates');
  assert.strictEqual(parsedAtom.items.length, 1);
  assert.strictEqual(parsedAtom.items[0].link, 'https://example.com/entry-1');

  console.log('RSS_PREVIEW_SECURITY_TESTS_PASSED (7/7)');
}

run().catch((err) => {
  console.error('RSS_PREVIEW_TEST_FAILED:', err.message || err);
  process.exit(1);
});
