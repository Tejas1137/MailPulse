import crypto from 'crypto';
import { Dependencies, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { hashToken } from '../utils/crypto.util';
import {
  buildPublicAssetUrl,
  deriveAssetPublicToken,
  generateTenantObjectKey,
  verifyTokenHashTimingSafe,
} from './storage-validation.util';

/**
 * MySQL database-backed image storage service.
 *
 * All uploaded email-template images and metadata are stored directly in
 * MySQL (`email_template_assets.file_data` LONGBLOB). No external
 * object-storage credentials are required.
 */
@Injectable()
@Dependencies(ConfigService)
export class ObjectStorageService {
  constructor(configService) {
    this.configService = configService;
    this.logger = new Logger(ObjectStorageService.name);
  }

  getStorageConfig() {
    const env = this.configService.get('env') || 'development';
    const port = this.configService.get('port') || 4000;
    const configuredBase = this.configService.get('storage.publicBaseUrl');

    // Never emit localhost URLs in production.
    const publicBaseUrl =
      configuredBase || (env === 'production' ? null : `http://localhost:${port}`);

    return {
      provider: 'database',
      publicBaseUrl,
      maxFileSizeBytes:
        this.configService.get('storage.maxFileSizeBytes') || 5 * 1024 * 1024,
    };
  }

  isConfigured() {
    return true;
  }

  getStatus() {
    const cfg = this.getStorageConfig();
    return {
      configured: true,
      provider: 'database',
      publicDeliveryEnabled: Boolean(cfg.publicBaseUrl),
    };
  }

  generateObjectKey(organizationId, extension, date) {
    return generateTenantObjectKey(organizationId, extension, date);
  }

  generatePublicAccessCredentials() {
    const publicId = crypto.randomUUID();
    const token = deriveAssetPublicToken(publicId);
    const publicTokenHash = hashToken(token);
    return { publicId, token, publicTokenHash };
  }

  resolvePublicUrl(publicId) {
    if (!publicId) return null;
    const cfg = this.getStorageConfig();
    if (!cfg.publicBaseUrl) return null;
    try {
      const token = deriveAssetPublicToken(publicId);
      return buildPublicAssetUrl({
        baseUrl: cfg.publicBaseUrl,
        publicId,
        token,
      });
    } catch {
      return null;
    }
  }

  verifyPublicToken(rawToken, storedHash) {
    return verifyTokenHashTimingSafe(rawToken, storedHash, hashToken);
  }
}
