'use strict';

const assert = require('assert');
const crypto = require('crypto');
const { BadRequestException, NotFoundException } = require('@nestjs/common');
const { validateEnv } = require('../dist/config/env.validation');
const {
  validateImageUpload,
  sanitizeDisplayFilename,
  generateTenantObjectKey,
  assertOrganizationOwnsObjectKey,
  assertAssetBelongsToOrganization,
  deriveAssetPublicToken,
  verifyTokenHashTimingSafe,
  buildPublicAssetUrl,
  extractImageDimensions,
} = require('../dist/common/storage/storage-validation.util');
const { ObjectStorageService } = require('../dist/common/storage/object-storage.service');

const ORG_A = '11111111-1111-4111-8111-111111111111';
const ORG_B = '22222222-2222-4222-8222-222222222222';
const PUBLIC_ID_A = '33333333-3333-4333-8333-333333333333';

function makePngBuffer(width = 16, height = 12) {
  const buf = Buffer.alloc(24, 0);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  buf.write('IHDR', 12, 'ascii');
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return buf;
}

function makeWebpVp8x(width = 640, height = 480) {
  const buf = Buffer.alloc(30, 0);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(22, 4);
  buf.write('WEBP', 8, 'ascii');
  buf.write('VP8X', 12, 'ascii');
  buf.writeUIntLE(width - 1, 24, 3);
  buf.writeUIntLE(height - 1, 27, 3);
  return buf;
}

function makeMockConfigService(map = {}) {
  return {
    get(key) {
      return map[key];
    },
  };
}

async function run() {
  const prevSecret = process.env.TOKEN_HASH_SECRET;
  process.env.TOKEN_HASH_SECRET = 'unit-test-token-hash-secret-32chars!';
  const hashFn = (raw) =>
    crypto.createHmac('sha256', process.env.TOKEN_HASH_SECRET).update(raw, 'utf8').digest('hex');

  try {
    // 1. Env validation defaults to database storage without any external object-storage creds
    {
      const parsed = validateEnv({
        NODE_ENV: 'development',
        PORT: '4000',
        STORAGE_PROVIDER: '',
      });
      assert.strictEqual(parsed.STORAGE_PROVIDER, 'database');
      assert.strictEqual(parsed.STORAGE_MAX_FILE_SIZE_BYTES, 5 * 1024 * 1024);
    }

    // 2. Env validation enforces HTTPS for STORAGE_PUBLIC_BASE_URL in production
    {
      const prodBaseEnv = {
        NODE_ENV: 'production',
        FRONTEND_URL: 'https://app.mailpulse.test',
        DATABASE_URL: 'mysql://app_prod:Str0ngDbPass987@db.internal:3306/mailpulse',
        JWT_ACCESS_SECRET: 'J9mK2pL5qR8sT1vW4xY7zA0bC3dE6fG9hI2jK5',
        JWT_REFRESH_SECRET: 'Q4wE7rT0yU3iO6pA9sD2fG5hJ8kL1zX4cV7bN0',
        TOKEN_HASH_SECRET: 'M6nB9vC2xZ5lK8jH1gF4dS7aP0oI3uY6tR9eW2',
        STORAGE_PROVIDER: 'database',
      };
      assert.throws(
        () =>
          validateEnv({
            ...prodBaseEnv,
            STORAGE_PUBLIC_BASE_URL: 'http://cdn.mailpulse.test',
          }),
        /https:\/\//,
      );
      const validProd = validateEnv({
        ...prodBaseEnv,
        STORAGE_PUBLIC_BASE_URL: 'https://assets.mailpulse.test',
      });
      assert.strictEqual(validProd.STORAGE_PROVIDER, 'database');
      assert.strictEqual(validProd.STORAGE_PUBLIC_BASE_URL, 'https://assets.mailpulse.test');
    }

    // 3. Env validation rejects removed external providers
    {
      assert.throws(
        () =>
          validateEnv({
            NODE_ENV: 'development',
            STORAGE_PROVIDER: 'r2',
          }),
        /STORAGE_PROVIDER/,
      );
    }

    // 4. ObjectStorageService reports database storage configured & never emits localhost in prod
    {
      const devService = new ObjectStorageService(
        makeMockConfigService({ env: 'development', port: 4000 }),
      );
      assert.strictEqual(devService.isConfigured(), true);
      assert.deepStrictEqual(devService.getStatus(), {
        configured: true,
        provider: 'database',
        publicDeliveryEnabled: true,
      });
      const devUrl = devService.resolvePublicUrl(PUBLIC_ID_A);
      assert(devUrl.startsWith(`http://localhost:4000/api/v1/public/assets/${PUBLIC_ID_A}/`));

      const prodService = new ObjectStorageService(
        makeMockConfigService({ env: 'production', port: 4000 }),
      );
      assert.strictEqual(prodService.getStorageConfig().publicBaseUrl, null);
      assert.strictEqual(prodService.resolvePublicUrl(PUBLIC_ID_A), null);
    }

    // 5. Random tenant-scoped object keys never include user filenames & reject SVG/EXE
    {
      const key1 = generateTenantObjectKey(ORG_A, 'png', new Date('2026-12-27T00:00:00Z'));
      const key2 = generateTenantObjectKey(ORG_A, 'png', new Date('2026-12-27T00:00:00Z'));
      assert(key1.startsWith(`orgs/${ORG_A}/templates/2026/12/`));
      assert(key1.endsWith('.png'));
      assert.notStrictEqual(key1, key2);
      assert.throws(() => generateTenantObjectKey('not-a-uuid', 'png'), BadRequestException);
      assert.throws(() => generateTenantObjectKey(ORG_A, 'svg'), BadRequestException);
      assert.throws(() => generateTenantObjectKey(ORG_A, 'exe'), BadRequestException);
    }

    // 6. Display filename sanitization & organization ownership isolation
    {
      assert.strictEqual(sanitizeDisplayFilename('../../evil/my<photo>.png'), 'my_photo_.png');
      assert.strictEqual(sanitizeDisplayFilename('..\\secret\\pic.jpg'), 'pic.jpg');

      const keyA = generateTenantObjectKey(ORG_A, 'png');
      assert.strictEqual(assertOrganizationOwnsObjectKey(ORG_A, keyA), true);
      assert.throws(() => assertOrganizationOwnsObjectKey(ORG_B, keyA), NotFoundException);
      assert.throws(
        () => assertAssetBelongsToOrganization({ organizationId: ORG_A, deletedAt: null }, ORG_B),
        NotFoundException,
      );
      assert.throws(
        () =>
          assertAssetBelongsToOrganization({ organizationId: ORG_A, deletedAt: new Date() }, ORG_A),
        NotFoundException,
      );
    }

    // 7. Image signature, dimension, and MIME validation
    {
      const png = makePngBuffer(64, 48);
      const validated = validateImageUpload({
        buffer: png,
        declaredMimeType: 'image/png',
        originalFilename: 'banner.png',
      });
      assert.strictEqual(validated.mimeType, 'image/png');
      assert.deepStrictEqual(extractImageDimensions(png, 'image/png'), { width: 64, height: 48 });

      const webp = makeWebpVp8x(640, 480);
      assert.deepStrictEqual(extractImageDimensions(webp, 'image/webp'), {
        width: 640,
        height: 480,
      });

      // Excessive image dimensions rejected
      const giantPng = makePngBuffer(12000, 100);
      assert.throws(
        () =>
          validateImageUpload({
            buffer: giantPng,
            declaredMimeType: 'image/png',
            originalFilename: 'giant.png',
          }),
        BadRequestException,
      );

      // SVG / HTML / spoofed MIME / executable rejected
      assert.throws(
        () =>
          validateImageUpload({
            buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
            declaredMimeType: 'image/svg+xml',
            originalFilename: 'logo.svg',
          }),
        BadRequestException,
      );
      assert.throws(
        () =>
          validateImageUpload({
            buffer: Buffer.from('<svg><script>alert(1)</script></svg>'),
            declaredMimeType: 'image/png',
            originalFilename: 'fake.png',
          }),
        BadRequestException,
      );
      assert.throws(
        () =>
          validateImageUpload({
            buffer: png,
            declaredMimeType: 'image/png',
            originalFilename: 'shell.exe',
          }),
        BadRequestException,
      );
    }

    // 8. Deterministic HMAC public token derivation, timing-safe check & URL builder
    {
      const token1 = deriveAssetPublicToken(PUBLIC_ID_A);
      const token2 = deriveAssetPublicToken(PUBLIC_ID_A);
      assert.strictEqual(token1, token2);
      assert(token1.length >= 32);

      const storedHash = hashFn(token1);
      assert.strictEqual(verifyTokenHashTimingSafe(token1, storedHash, hashFn), true);
      assert.strictEqual(verifyTokenHashTimingSafe('wrong-token-1234567890', storedHash, hashFn), false);
      assert.strictEqual(verifyTokenHashTimingSafe('short', storedHash, hashFn), false);

      assert.strictEqual(
        buildPublicAssetUrl({
          baseUrl: 'https://assets.mailpulse.test/',
          publicId: PUBLIC_ID_A,
          token: token1,
        }),
        `https://assets.mailpulse.test/api/v1/public/assets/${PUBLIC_ID_A}/${token1}`,
      );
      assert.strictEqual(
        buildPublicAssetUrl({
          baseUrl: 'javascript:alert(1)',
          publicId: PUBLIC_ID_A,
          token: token1,
        }),
        null,
      );
    }

    console.log('STORAGE_FOUNDATION_TESTS_PASSED (8/8)');
  } finally {
    if (prevSecret === undefined) {
      delete process.env.TOKEN_HASH_SECRET;
    } else {
      process.env.TOKEN_HASH_SECRET = prevSecret;
    }
  }
}

run().catch((err) => {
  console.error('STORAGE_FOUNDATION_TEST_FAILED:', err.message || err);
  process.exit(1);
});
