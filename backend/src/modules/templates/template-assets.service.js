import path from 'path';
import {
  BadRequestException,
  Dependencies,
  Injectable,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ObjectStorageService } from '../../common/storage/object-storage.service';
import { EntitlementService } from '../billing/entitlement.service';
import { USAGE_METRICS } from '../billing/billing.constants';
import {
  assertAssetBelongsToOrganization,
  extractImageDimensions,
  sanitizeDisplayFilename,
  validateImageUpload,
} from '../../common/storage/storage-validation.util';
import {
  publicIdParamSchema,
  publicTokenParamSchema,
  uploadAssetBodySchema,
} from './template-assets.schemas';

/**
 * Safe public projection for EmailTemplateAsset metadata responses.
 * Intentionally excludes binary `fileData`, `publicTokenHash`, `storageKey`,
 * `storedFilename`, and internal storage provider fields.
 */
const TEMPLATE_ASSET_PUBLIC_SELECT = Object.freeze({
  id: true,
  organizationId: true,
  uploadedByUserId: true,
  originalFilename: true,
  mimeType: true,
  sizeBytes: true,
  width: true,
  height: true,
  altText: true,
  publicId: true,
  createdAt: true,
  updatedAt: true,
});

const TEMPLATE_ASSET_OWNERSHIP_SELECT = Object.freeze({
  id: true,
  organizationId: true,
  deletedAt: true,
});

const TEMPLATE_ASSET_PUBLIC_DELIVERY_SELECT = Object.freeze({
  id: true,
  mimeType: true,
  fileData: true,
  publicTokenHash: true,
  deletedAt: true,
  organization: {
    select: {
      status: true,
      deletedAt: true,
    },
  },
});

@Injectable()
@Dependencies(PrismaService, ObjectStorageService, EntitlementService)
export class TemplateAssetsService {
  constructor(prismaService, objectStorageService, entitlementService = null) {
    this.prisma = prismaService;
    this.storage = objectStorageService;
    this.entitlements = entitlementService;
    this.logger = new Logger(TemplateAssetsService.name);
  }

  _formatPublicAsset(row) {
    const publicUrl = this.storage.resolvePublicUrl(row.publicId);
    return {
      assetId: row.id,
      id: row.id,
      organizationId: row.organizationId,
      uploadedByUserId: row.uploadedByUserId,
      originalFilename: row.originalFilename,
      mimeType: row.mimeType,
      fileSize: row.sizeBytes,
      sizeBytes: row.sizeBytes,
      width: row.width ?? null,
      height: row.height ?? null,
      altText: row.altText ?? null,
      publicUrl,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  async uploadAsset(authContext, file, body = {}) {
    if (!file || !file.buffer) {
      throw new BadRequestException('An image file must be uploaded in the "file" field.');
    }

    const storageConfig = this.storage.getStorageConfig();
    const maxSizeBytes = storageConfig.maxFileSizeBytes || 5 * 1024 * 1024;

    if (file.buffer.length > maxSizeBytes) {
      throw new PayloadTooLargeException('Uploaded file exceeds the maximum allowed size.');
    }

    const parsedBody = uploadAssetBodySchema.safeParse(body || {});
    if (!parsedBody.success) {
      const msg = parsedBody.error.issues[0]?.message || 'Invalid asset metadata.';
      throw new BadRequestException(msg);
    }
    const altText =
      parsedBody.data.altText && parsedBody.data.altText.length > 0
        ? parsedBody.data.altText
        : null;

    const validated = validateImageUpload({
      buffer: file.buffer,
      declaredMimeType: file.mimetype,
      originalFilename: file.originalname,
      maxSizeBytes,
    });

    const dimensions = extractImageDimensions(file.buffer, validated.mimeType);
    const safeFilename = sanitizeDisplayFilename(file.originalname);
    const storageKey = this.storage.generateObjectKey(
      authContext.organizationId,
      validated.extension,
    );
    const storedFilename = path.posix.basename(storageKey);

    // Raw public token is derived via HMAC and NEVER persisted in MySQL.
    const { publicId, publicTokenHash } = this.storage.generatePublicAccessCredentials();

    const doCreate = async (tx) => {
      if (this.entitlements) {
        await this.entitlements.assertWithinLimit(
          authContext.organizationId,
          USAGE_METRICS.STORAGE_BYTES,
          { increment: file.buffer.length, db: tx },
        );
      }
      return tx.emailTemplateAsset.create({
      data: {
        organizationId: authContext.organizationId,
        uploadedByUserId: authContext.userId,
        originalFilename: safeFilename,
        storedFilename,
        storageProvider: 'database',
        storageKey,
        mimeType: validated.mimeType,
        sizeBytes: validated.sizeBytes,
        fileData: file.buffer,
        width: dimensions.width,
        height: dimensions.height,
        altText,
        publicId,
        publicTokenHash,
        publicUrl: null,
      },
      select: TEMPLATE_ASSET_PUBLIC_SELECT,
    });
    };

    const created = this.entitlements
      ? await this.entitlements.runWithOrgLock(authContext.organizationId, doCreate)
      : await doCreate(this.prisma);

    return this._formatPublicAsset(created);
  }

  async listAssets(organizationId, query = {}) {
    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const where = {
      organizationId,
      deletedAt: null,
    };

    if (query.mimeType) {
      where.mimeType = query.mimeType;
    }

    if (query.search) {
      where.originalFilename = { contains: query.search };
    }

    const [rows, total] = await Promise.all([
      this.prisma.emailTemplateAsset.findMany({
        where,
        select: TEMPLATE_ASSET_PUBLIC_SELECT,
        orderBy: [{ createdAt: 'desc' }],
        skip,
        take: limit,
      }),
      this.prisma.emailTemplateAsset.count({ where }),
    ]);

    return {
      items: rows.map((row) => this._formatPublicAsset(row)),
      pagination: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async getAssetById(organizationId, assetId) {
    const asset = await this.prisma.emailTemplateAsset.findFirst({
      where: {
        id: assetId,
        organizationId,
        deletedAt: null,
      },
      select: TEMPLATE_ASSET_PUBLIC_SELECT,
    });

    if (!asset) {
      throw new NotFoundException('Asset not found.');
    }

    return this._formatPublicAsset(asset);
  }

  async deleteAsset(authContext, assetId) {
    const asset = await this.prisma.emailTemplateAsset.findFirst({
      where: {
        id: assetId,
        organizationId: authContext.organizationId,
        deletedAt: null,
      },
      select: TEMPLATE_ASSET_OWNERSHIP_SELECT,
    });

    if (!asset) {
      throw new NotFoundException('Asset not found.');
    }

    assertAssetBelongsToOrganization(asset, authContext.organizationId);

    await this.prisma.emailTemplateAsset.update({
      where: { id: asset.id },
      data: { deletedAt: new Date() },
    });

    return {
      deleted: true,
      assetId: asset.id,
    };
  }

  /**
   * Public unauthenticated binary delivery.
   * Always throws uniform NotFoundException (404) on invalid format, missing row,
   * soft-deleted asset, suspended/deleted organization, or invalid token.
   */
  async getPublicAssetBinary(publicId, rawToken) {
    const idCheck = publicIdParamSchema.safeParse(publicId);
    const tokenCheck = publicTokenParamSchema.safeParse(rawToken);
    if (!idCheck.success || !tokenCheck.success) {
      throw new NotFoundException('Asset not found.');
    }

    const asset = await this.prisma.emailTemplateAsset.findFirst({
      where: {
        publicId: idCheck.data,
        deletedAt: null,
      },
      select: TEMPLATE_ASSET_PUBLIC_DELIVERY_SELECT,
    });

    if (
      !asset ||
      asset.deletedAt !== null ||
      !asset.organization ||
      asset.organization.status !== 'ACTIVE' ||
      asset.organization.deletedAt !== null
    ) {
      throw new NotFoundException('Asset not found.');
    }

    const validToken = this.storage.verifyPublicToken(
      tokenCheck.data,
      asset.publicTokenHash,
    );
    if (!validToken) {
      throw new NotFoundException('Asset not found.');
    }

    if (!asset.fileData || asset.fileData.length === 0) {
      throw new NotFoundException('Asset not found.');
    }

    const buffer = Buffer.isBuffer(asset.fileData)
      ? asset.fileData
      : Buffer.from(asset.fileData);

    return {
      mimeType: asset.mimeType,
      fileData: buffer,
    };
  }
}
