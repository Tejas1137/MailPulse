import crypto from 'crypto';
import { BadRequestException, NotFoundException } from '@nestjs/common';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const MAX_IMAGE_DIMENSION_PX = 8000;

/**
 * Explicit allowlist of safe raster email image formats.
 * SVG, HTML, JavaScript, executables, archives, and active-content formats
 * are intentionally excluded and rejected by default.
 */
export const ALLOWED_IMAGE_MIME_TYPES = Object.freeze({
  'image/jpeg': Object.freeze({ extension: 'jpg', label: 'JPEG' }),
  'image/png': Object.freeze({ extension: 'png', label: 'PNG' }),
  'image/gif': Object.freeze({ extension: 'gif', label: 'GIF' }),
  'image/webp': Object.freeze({ extension: 'webp', label: 'WebP' }),
});

export const BLOCKED_IMAGE_EXTENSIONS = Object.freeze([
  '.svg',
  '.svgz',
  '.html',
  '.htm',
  '.xhtml',
  '.xml',
  '.js',
  '.mjs',
  '.php',
  '.exe',
  '.bat',
  '.sh',
  '.dll',
  '.pdf',
]);

export function detectImageMimeFromSignature(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  // GIF: GIF87a or GIF89a
  const gifHeader = buffer.subarray(0, 6).toString('ascii');
  if (gifHeader === 'GIF87a' || gifHeader === 'GIF89a') {
    return 'image/gif';
  }

  // WebP: RIFF....WEBP
  const riff = buffer.subarray(0, 4).toString('ascii');
  const webp = buffer.subarray(8, 12).toString('ascii');
  if (riff === 'RIFF' && webp === 'WEBP') {
    return 'image/webp';
  }

  return null;
}

export function isActiveContentOrSvg(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return false;
  }

  const head = buffer.subarray(0, Math.min(512, buffer.length)).toString('utf8').toLowerCase();
  return (
    head.includes('<svg') ||
    head.includes('<script') ||
    head.includes('<!doctype html') ||
    head.includes('<html') ||
    head.includes('<?xml') ||
    head.includes('<?php')
  );
}

export function extractImageDimensions(buffer, mimeType) {
  try {
    if (!Buffer.isBuffer(buffer)) return { width: null, height: null };

    if (mimeType === 'image/png' && buffer.length >= 24) {
      return {
        width: buffer.readUInt32BE(16),
        height: buffer.readUInt32BE(20),
      };
    }

    if (mimeType === 'image/gif' && buffer.length >= 10) {
      return {
        width: buffer.readUInt16LE(6),
        height: buffer.readUInt16LE(8),
      };
    }

    if (mimeType === 'image/jpeg' && buffer.length >= 4) {
      let offset = 2;
      while (offset + 9 < buffer.length) {
        if (buffer[offset] !== 0xff) break;
        const marker = buffer[offset + 1];
        if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
          return {
            height: buffer.readUInt16BE(offset + 5),
            width: buffer.readUInt16BE(offset + 7),
          };
        }
        const length = buffer.readUInt16BE(offset + 2);
        if (length < 2) break;
        offset += 2 + length;
      }
    }

    if (mimeType === 'image/webp' && buffer.length >= 30) {
      const chunkHeader = buffer.subarray(12, 16).toString('ascii');
      if (chunkHeader === 'VP8X') {
        const width = 1 + buffer.readUIntLE(24, 3);
        const height = 1 + buffer.readUIntLE(27, 3);
        return { width, height };
      }
      if (chunkHeader === 'VP8L' && buffer.length >= 25) {
        const bits = buffer.readUInt32LE(21);
        return {
          width: (bits & 0x3fff) + 1,
          height: ((bits >> 14) & 0x3fff) + 1,
        };
      }
      if (chunkHeader === 'VP8 ' && buffer.length >= 30) {
        return {
          width: buffer.readUInt16LE(26) & 0x3fff,
          height: buffer.readUInt16LE(28) & 0x3fff,
        };
      }
    }
  } catch {
    return { width: null, height: null };
  }

  return { width: null, height: null };
}

export function validateImageUpload({
  buffer,
  declaredMimeType,
  originalFilename,
  maxSizeBytes = 5 * 1024 * 1024,
}) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new BadRequestException('Image file content is required.');
  }

  if (buffer.length > maxSizeBytes) {
    throw new BadRequestException('Image file exceeds the maximum allowed size.');
  }

  const normalizedName =
    typeof originalFilename === 'string' ? originalFilename.trim().toLowerCase() : '';
  if (BLOCKED_IMAGE_EXTENSIONS.some((ext) => normalizedName.endsWith(ext))) {
    throw new BadRequestException('This file format is not allowed for security reasons.');
  }

  const normalizedDeclared =
    typeof declaredMimeType === 'string' ? declaredMimeType.trim().toLowerCase() : '';
  if (normalizedDeclared && !ALLOWED_IMAGE_MIME_TYPES[normalizedDeclared]) {
    throw new BadRequestException(
      'Unsupported image type. Allowed types: JPEG, PNG, GIF, and WebP.',
    );
  }

  if (isActiveContentOrSvg(buffer)) {
    throw new BadRequestException('SVG, HTML, and active-content files are not allowed.');
  }

  const detectedMime = detectImageMimeFromSignature(buffer);
  if (!detectedMime || !ALLOWED_IMAGE_MIME_TYPES[detectedMime]) {
    throw new BadRequestException(
      'Invalid or unsupported image file signature. Allowed types: JPEG, PNG, GIF, and WebP.',
    );
  }

  if (normalizedDeclared && normalizedDeclared !== detectedMime) {
    throw new BadRequestException(
      'Declared MIME type does not match the actual image file content.',
    );
  }

  const dimensions = extractImageDimensions(buffer, detectedMime);
  if (
    dimensions.width !== null &&
    dimensions.height !== null &&
    (dimensions.width <= 0 ||
      dimensions.height <= 0 ||
      dimensions.width > MAX_IMAGE_DIMENSION_PX ||
      dimensions.height > MAX_IMAGE_DIMENSION_PX)
  ) {
    throw new BadRequestException(
      `Image dimensions must be between 1 and ${MAX_IMAGE_DIMENSION_PX} pixels.`,
    );
  }

  return {
    mimeType: detectedMime,
    extension: ALLOWED_IMAGE_MIME_TYPES[detectedMime].extension,
    sizeBytes: buffer.length,
    width: dimensions.width,
    height: dimensions.height,
  };
}

export function sanitizeDisplayFilename(originalFilename) {
  if (typeof originalFilename !== 'string') {
    return 'image';
  }
  const base = originalFilename.replace(/\\/g, '/').split('/').pop() || 'image';
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, '_')
    .trim()
    .slice(0, 255);
  return cleaned.length > 0 ? cleaned : 'image';
}

export function generateTenantObjectKey(organizationId, extension, date = new Date()) {
  if (typeof organizationId !== 'string' || !UUID_REGEX.test(organizationId.trim())) {
    throw new BadRequestException('A valid organization identifier is required.');
  }

  const allowedExtensions = Object.values(ALLOWED_IMAGE_MIME_TYPES).map((item) => item.extension);
  const normalizedExt = typeof extension === 'string' ? extension.trim().toLowerCase() : '';
  if (!allowedExtensions.includes(normalizedExt)) {
    throw new BadRequestException('Unsupported file extension.');
  }

  const orgId = organizationId.trim().toLowerCase();
  const year = String(date.getUTCFullYear());
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const randomId = crypto.randomUUID();

  return `orgs/${orgId}/templates/${year}/${month}/${randomId}.${normalizedExt}`;
}

export function assertOrganizationOwnsObjectKey(organizationId, storageKey) {
  if (typeof organizationId !== 'string' || !UUID_REGEX.test(organizationId.trim())) {
    throw new NotFoundException('Asset not found.');
  }

  const expectedPrefix = `orgs/${organizationId.trim().toLowerCase()}/`;
  if (
    typeof storageKey !== 'string' ||
    !storageKey.startsWith(expectedPrefix) ||
    storageKey.includes('..') ||
    storageKey.includes('\\')
  ) {
    throw new NotFoundException('Asset not found.');
  }

  return true;
}

export function assertAssetBelongsToOrganization(asset, organizationId) {
  if (!asset || asset.deletedAt !== null || asset.organizationId !== organizationId) {
    throw new NotFoundException('Asset not found.');
  }
  return true;
}

/**
 * Derives an unforgeable URL-safe public access token from a random asset publicId
 * using HMAC-SHA256 and TOKEN_HASH_SECRET. Raw tokens are NEVER persisted in MySQL.
 */
export function deriveAssetPublicToken(publicId) {
  if (typeof publicId !== 'string' || !UUID_REGEX.test(publicId.trim())) {
    throw new Error('A valid asset publicId UUID is required.');
  }
  const secret = process.env.TOKEN_HASH_SECRET;
  if (typeof secret !== 'string' || secret.trim().length === 0) {
    throw new Error('TOKEN_HASH_SECRET is not configured.');
  }
  return crypto
    .createHmac('sha256', secret)
    .update(`mailpulse:public-asset:${publicId.trim().toLowerCase()}`, 'utf8')
    .digest('base64url');
}

/**
 * Timing-safe verification of a supplied public token against the stored HMAC hash.
 */
export function verifyTokenHashTimingSafe(rawToken, storedHash, hashFn) {
  if (
    typeof rawToken !== 'string' ||
    rawToken.length < 16 ||
    typeof storedHash !== 'string' ||
    storedHash.length === 0
  ) {
    return false;
  }

  let computedHash;
  try {
    computedHash = hashFn(rawToken);
  } catch {
    return false;
  }

  const a = Buffer.from(computedHash, 'hex');
  const b = Buffer.from(storedHash, 'hex');
  if (a.length === 0 || a.length !== b.length) {
    return false;
  }

  return crypto.timingSafeEqual(a, b);
}

/**
 * Builds a public delivery URL for an asset (`GET /api/v1/public/assets/:publicId/:token`).
 * Never returns localhost URLs in production.
 */
export function buildPublicAssetUrl({ baseUrl, publicId, token }) {
  if (!publicId || !token || typeof baseUrl !== 'string' || !baseUrl.trim()) {
    return null;
  }

  let parsed;
  try {
    parsed = new URL(baseUrl.trim());
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }

  const normalizedBase = baseUrl.trim().replace(/\/+$/, '');
  return `${normalizedBase}/api/v1/public/assets/${encodeURIComponent(publicId)}/${encodeURIComponent(token)}`;
}
