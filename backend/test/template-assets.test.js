'use strict';

const assert = require('assert');
const crypto = require('crypto');
const {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  PayloadTooLargeException,
} = require('@nestjs/common');
const { Reflector } = require('@nestjs/core');
const { PermissionsGuard } = require('../dist/common/guards/permissions.guard');
const { IS_PUBLIC_KEY } = require('../dist/common/decorators/public.decorator');
const {
  deriveAssetPublicToken,
  generateTenantObjectKey,
  verifyTokenHashTimingSafe,
  buildPublicAssetUrl,
  assertAssetBelongsToOrganization,
} = require('../dist/common/storage/storage-validation.util');
const { TemplateAssetsService } = require('../dist/modules/templates/template-assets.service');
const { AssetsController } = require('../dist/modules/templates/assets.controller');
const { PublicAssetsController } = require('../dist/modules/templates/public-assets.controller');
const {
  OWNER_PERMISSIONS,
  ADMIN_PERMISSIONS,
  EDITOR_PERMISSIONS,
  VIEWER_PERMISSIONS,
} = require('../src/modules/organizations/constants/default-roles');

const ORG_A = '11111111-1111-4111-8111-111111111111';
const ORG_B = '22222222-2222-4222-8222-222222222222';
const USER_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const USER_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const AUTH_A = { userId: USER_A, organizationId: ORG_A };
const AUTH_B = { userId: USER_B, organizationId: ORG_B };

function makePng(w = 32, h = 24) {
  const buf = Buffer.alloc(24, 0);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  buf.write('IHDR', 12, 'ascii');
  buf.writeUInt32BE(w, 16);
  buf.writeUInt32BE(h, 20);
  return buf;
}

function makeJpeg() {
  return Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]);
}

function makeGif() {
  const buf = Buffer.alloc(14, 0);
  buf.write('GIF89a', 0, 'ascii');
  buf.writeUInt16LE(10, 6);
  buf.writeUInt16LE(8, 8);
  return buf;
}

function makeWebp() {
  const buf = Buffer.alloc(16, 0);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(8, 4);
  buf.write('WEBP', 8, 'ascii');
  buf.write('VP8 ', 12, 'ascii');
  return buf;
}

function applySelect(row, select, orgStates) {
  if (!select) return { ...row };
  const out = {};
  for (const [k, v] of Object.entries(select)) {
    if (k === 'organization' && v?.select) {
      out.organization = orgStates.get(row.organizationId) || { status: 'ACTIVE', deletedAt: null };
    } else if (v) {
      out[k] = row[k];
    }
  }
  return out;
}

function createHarness() {
  const rows = [];
  const orgStates = new Map([
    [ORG_A, { status: 'ACTIVE', deletedAt: null }],
    [ORG_B, { status: 'ACTIVE', deletedAt: null }],
  ]);

  const hashFn = (raw) =>
    crypto.createHmac('sha256', process.env.TOKEN_HASH_SECRET).update(raw, 'utf8').digest('hex');

  let seq = 1;
  const prisma = {
    emailTemplateAsset: {
      async create({ data, select }) {
        const row = {
          id: `00000000-0000-4000-8000-${String(seq++).padStart(12, '0')}`,
          ...data,
          deletedAt: null,
          createdAt: new Date(Date.now() + seq),
          updatedAt: new Date(Date.now() + seq),
        };
        rows.push(row);
        return applySelect(row, select, orgStates);
      },
      async findMany({ where, select, skip = 0, take = 20 }) {
        const filtered = rows
          .filter((r) => {
            if (r.organizationId !== where.organizationId) return false;
            if (where.deletedAt === null && r.deletedAt !== null) return false;
            if (where.mimeType && r.mimeType !== where.mimeType) return false;
            if (where.originalFilename?.contains && !r.originalFilename.includes(where.originalFilename.contains)) {
              return false;
            }
            return true;
          })
          .sort((a, b) => b.createdAt - a.createdAt);
        return filtered.slice(skip, skip + take).map((r) => applySelect(r, select, orgStates));
      },
      async count({ where }) {
        return rows.filter((r) => {
          if (r.organizationId !== where.organizationId) return false;
          if (where.deletedAt === null && r.deletedAt !== null) return false;
          if (where.mimeType && r.mimeType !== where.mimeType) return false;
          if (where.originalFilename?.contains && !r.originalFilename.includes(where.originalFilename.contains)) {
            return false;
          }
          return true;
        }).length;
      },
      async findFirst({ where, select }) {
        const row = rows.find((r) => {
          if (where.id && r.id !== where.id) return false;
          if (where.publicId && r.publicId !== where.publicId) return false;
          if (where.organizationId && r.organizationId !== where.organizationId) return false;
          if (where.deletedAt === null && r.deletedAt !== null) return false;
          return true;
        });
        return row ? applySelect(row, select, orgStates) : null;
      },
      async update({ where, data }) {
        const row = rows.find((r) => r.id === where.id);
        if (!row) throw new Error('Not found');
        Object.assign(row, data);
        return row;
      },
    },
  };

  const storage = {
    getStorageConfig: () => ({
      provider: 'database',
      publicBaseUrl: 'https://assets.mailpulse.test',
      maxFileSizeBytes: 5 * 1024 * 1024,
    }),
    generateObjectKey: (orgId, ext) => generateTenantObjectKey(orgId, ext),
    generatePublicAccessCredentials: () => {
      const publicId = crypto.randomUUID();
      const token = deriveAssetPublicToken(publicId);
      return { publicId, token, publicTokenHash: hashFn(token) };
    },
    resolvePublicUrl: (publicId) =>
      buildPublicAssetUrl({
        baseUrl: 'https://assets.mailpulse.test',
        publicId,
        token: deriveAssetPublicToken(publicId),
      }),
    verifyPublicToken: (rawToken, storedHash) =>
      verifyTokenHashTimingSafe(rawToken, storedHash, hashFn),
  };

  const service = new TemplateAssetsService(prisma, storage);
  return { service, rows, orgStates };
}

function checkPermission(handlerName, permissions) {
  const reflector = new Reflector();
  const guard = new PermissionsGuard(reflector);
  const ctx = {
    getHandler: () => AssetsController.prototype[handlerName],
    getClass: () => AssetsController,
    switchToHttp: () => ({
      getRequest: () => ({ user: { role: { permissions } } }),
    }),
  };
  return guard.canActivate(ctx);
}

async function run() {
  const prevSecret = process.env.TOKEN_HASH_SECRET;
  process.env.TOKEN_HASH_SECRET = 'unit-test-assets-service-secret-32c!';

  try {
    // 1. Valid JPEG, PNG, GIF, WebP stored in MySQL LONGBLOB; metadata omits binary & hash
    {
      const { service, rows } = createHarness();
      const cases = [
        { originalname: '../../hero.png', mimetype: 'image/png', buffer: makePng(120, 80), expectMime: 'image/png', altText: 'Hero banner' },
        { originalname: 'photo.jpg', mimetype: 'image/jpeg', buffer: makeJpeg(), expectMime: 'image/jpeg' },
        { originalname: 'anim.gif', mimetype: 'image/gif', buffer: makeGif(), expectMime: 'image/gif' },
        { originalname: 'modern.webp', mimetype: 'image/webp', buffer: makeWebp(), expectMime: 'image/webp' },
      ];
      for (const c of cases) {
        const created = await service.uploadAsset(AUTH_A, c, { altText: c.altText });
        assert.strictEqual(created.organizationId, ORG_A);
        assert.strictEqual(created.uploadedByUserId, USER_A);
        assert.strictEqual(created.assetId, created.id);
        assert.strictEqual(created.fileSize, c.buffer.length);
        assert.strictEqual(created.sizeBytes, c.buffer.length);
        assert.strictEqual(created.mimeType, c.expectMime);
        assert(created.publicUrl.startsWith('https://assets.mailpulse.test/api/v1/public/assets/'));
        assert(!('fileData' in created), 'Must not expose binary fileData');
        assert(!('publicTokenHash' in created), 'Must not expose publicTokenHash');
        assert(!('storageKey' in created), 'Must not expose internal storageKey');
        assert(!('storageProvider' in created), 'Must not expose internal storageProvider');
      }
      assert.strictEqual(rows.length, 4);
      assert.strictEqual(rows[0].originalFilename, 'hero.png');
      assert.strictEqual(rows[0].storageProvider, 'database');
      assert.strictEqual(rows[0].altText, 'Hero banner');
      assert.strictEqual(rows[0].publicUrl, null, 'Raw tokenized URL must not be persisted in DB');
      assert(Buffer.isBuffer(rows[0].fileData));
      assert.strictEqual(rows[0].width, 120);
      assert.strictEqual(rows[0].height, 80);
    }

    // 2. Unsupported MIME, SVG, fake ext, invalid magic bytes, >5 MB (413)
    {
      const { service, rows } = createHarness();
      await assert.rejects(() => service.uploadAsset(AUTH_A, null), BadRequestException);
      await assert.rejects(() => service.uploadAsset(AUTH_A, { originalname: 'bad.exe', mimetype: 'image/png', buffer: makePng() }), BadRequestException);
      await assert.rejects(() => service.uploadAsset(AUTH_A, { originalname: 'mismatch.png', mimetype: 'image/png', buffer: makeJpeg() }), BadRequestException);
      await assert.rejects(() => service.uploadAsset(AUTH_A, { originalname: 'fake.png', mimetype: 'image/png', buffer: Buffer.from('not an image at all 12345') }), BadRequestException);
      await assert.rejects(() => service.uploadAsset(AUTH_A, { originalname: 'logo.svg', mimetype: 'image/svg+xml', buffer: Buffer.from('<svg><script>alert(1)</script></svg>') }), BadRequestException);
      await assert.rejects(() => service.uploadAsset(AUTH_A, { originalname: 'page.png', mimetype: 'image/png', buffer: Buffer.from('<!doctype html><html><script>x()</script></html>') }), BadRequestException);

      const tooBig = Buffer.alloc(5 * 1024 * 1024 + 10, 0);
      makePng().copy(tooBig, 0);
      await assert.rejects(
        () => service.uploadAsset(AUTH_A, { originalname: 'huge.png', mimetype: 'image/png', buffer: tooBig }),
        PayloadTooLargeException,
      );
      assert.strictEqual(rows.length, 0);
    }

    // 3. Listing, pagination, search, mime filter, getById, and cross-tenant isolation
    {
      const { service } = createHarness();
      const a1 = await service.uploadAsset(AUTH_A, { originalname: 'alpha.png', mimetype: 'image/png', buffer: makePng() });
      await service.uploadAsset(AUTH_A, { originalname: 'beta.jpg', mimetype: 'image/jpeg', buffer: makeJpeg() });
      await service.uploadAsset(AUTH_B, { originalname: 'orgb.png', mimetype: 'image/png', buffer: makePng() });

      const page1 = await service.listAssets(ORG_A, { page: 1, limit: 1 });
      assert.strictEqual(page1.items.length, 1);
      assert.strictEqual(page1.pagination.total, 2);
      assert.strictEqual(page1.pagination.totalPages, 2);
      assert(!('fileData' in page1.items[0]));
      assert(!('publicTokenHash' in page1.items[0]));

      const search = await service.listAssets(ORG_A, { page: 1, limit: 10, search: 'alpha' });
      assert.strictEqual(search.items.length, 1);
      assert.strictEqual(search.items[0].id, a1.id);

      const mime = await service.listAssets(ORG_A, { page: 1, limit: 10, mimeType: 'image/jpeg' });
      assert.strictEqual(mime.items.length, 1);
      assert.strictEqual(mime.items[0].originalFilename, 'beta.jpg');

      const detail = await service.getAssetById(ORG_A, a1.id);
      assert.strictEqual(detail.id, a1.id);
      assert(!('fileData' in detail));

      await assert.rejects(() => service.getAssetById(ORG_B, a1.id), NotFoundException);
    }

    // 4. Public delivery: valid token returns binary; invalid token, deleted asset, suspended org -> 404
    {
      const { service, rows, orgStates } = createHarness();
      const png = makePng(80, 60);
      const a1 = await service.uploadAsset(AUTH_A, { originalname: 'pub.png', mimetype: 'image/png', buffer: png });
      const parts = a1.publicUrl.split('/');
      const token = parts.pop();
      const publicId = parts.pop();

      const delivered = await service.getPublicAssetBinary(publicId, token);
      assert.strictEqual(delivered.mimeType, 'image/png');
      assert(delivered.fileData.equals(png));

      // Invalid token / malformed UUID -> uniform 404
      await assert.rejects(
        () => service.getPublicAssetBinary(publicId, 'invalid-token-value-12345'),
        NotFoundException,
      );
      await assert.rejects(
        () => service.getPublicAssetBinary('not-a-uuid', token),
        NotFoundException,
      );

      // Suspended org -> 404
      orgStates.set(ORG_A, { status: 'SUSPENDED', deletedAt: null });
      await assert.rejects(() => service.getPublicAssetBinary(publicId, token), NotFoundException);

      // Soft-deleted org -> 404
      orgStates.set(ORG_A, { status: 'ACTIVE', deletedAt: new Date() });
      await assert.rejects(() => service.getPublicAssetBinary(publicId, token), NotFoundException);

      // Restore org -> works again until soft-delete
      orgStates.set(ORG_A, { status: 'ACTIVE', deletedAt: null });
      const deliveredAgain = await service.getPublicAssetBinary(publicId, token);
      assert(deliveredAgain.fileData.equals(png));

      // Soft-delete immediately revokes public URL
      const del = await service.deleteAsset(AUTH_A, a1.id);
      assert.deepStrictEqual(del, { deleted: true, assetId: a1.id });
      assert.notStrictEqual(rows[0].deletedAt, null);
      await assert.rejects(() => service.getPublicAssetBinary(publicId, token), NotFoundException);
      await assert.rejects(() => service.deleteAsset(AUTH_A, a1.id), NotFoundException);
    }

    // 5. Cross-tenant delete rejected with 404
    {
      const { service, rows } = createHarness();
      const a1 = await service.uploadAsset(AUTH_A, { originalname: 'secret.png', mimetype: 'image/png', buffer: makePng() });
      await assert.rejects(() => service.deleteAsset(AUTH_B, a1.id), NotFoundException);
      assert.strictEqual(rows[0].deletedAt, null);
    }

    // 6. RBAC permission enforcement & @Public() decorator on PublicAssetsController
    {
      assert.strictEqual(checkPermission('uploadAsset', OWNER_PERMISSIONS), true);
      assert.strictEqual(checkPermission('listAssets', OWNER_PERMISSIONS), true);
      assert.strictEqual(checkPermission('getAssetById', OWNER_PERMISSIONS), true);
      assert.strictEqual(checkPermission('deleteAsset', OWNER_PERMISSIONS), true);

      assert.strictEqual(checkPermission('uploadAsset', ADMIN_PERMISSIONS), true);
      assert.strictEqual(checkPermission('deleteAsset', ADMIN_PERMISSIONS), true);

      assert.strictEqual(checkPermission('uploadAsset', EDITOR_PERMISSIONS), true);
      assert.strictEqual(checkPermission('listAssets', EDITOR_PERMISSIONS), true);
      assert.throws(() => checkPermission('deleteAsset', EDITOR_PERMISSIONS), ForbiddenException);

      assert.strictEqual(checkPermission('listAssets', VIEWER_PERMISSIONS), true);
      assert.strictEqual(checkPermission('getAssetById', VIEWER_PERMISSIONS), true);
      assert.throws(() => checkPermission('uploadAsset', VIEWER_PERMISSIONS), ForbiddenException);
      assert.throws(() => checkPermission('deleteAsset', VIEWER_PERMISSIONS), ForbiddenException);

      const reflector = new Reflector();
      const isPublic = reflector.get(IS_PUBLIC_KEY, PublicAssetsController.prototype.servePublicAsset);
      assert.strictEqual(isPublic, true, 'servePublicAsset must be marked @Public()');
    }

    // 7. Ownership helper rejects null
    assert.throws(() => assertAssetBelongsToOrganization(null, ORG_A), NotFoundException);

    console.log('TEMPLATE_ASSETS_TESTS_PASSED (7/7)');
  } finally {
    if (prevSecret === undefined) {
      delete process.env.TOKEN_HASH_SECRET;
    } else {
      process.env.TOKEN_HASH_SECRET = prevSecret;
    }
  }
}

run().catch((err) => {
  console.error('TEMPLATE_ASSETS_TEST_FAILED:', err.message || err);
  process.exit(1);
});
