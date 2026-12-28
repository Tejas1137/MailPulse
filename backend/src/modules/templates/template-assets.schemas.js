import { z } from 'zod';

export const assetIdParamSchema = z.string().uuid('Invalid asset ID format.');

export const publicIdParamSchema = z.string().uuid('Invalid public asset ID.');

export const publicTokenParamSchema = z
  .string()
  .min(16, 'Invalid asset token.')
  .max(200, 'Invalid asset token.')
  .regex(/^[A-Za-z0-9_-]+$/, 'Invalid asset token.');

export const uploadAssetBodySchema = z
  .object({
    altText: z
      .string()
      .trim()
      .max(300, 'Alt text must be 300 characters or fewer.')
      .optional(),
  })
  .passthrough();

export const listAssetsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().trim().max(150).optional(),
    mimeType: z
      .enum(['image/jpeg', 'image/png', 'image/gif', 'image/webp'])
      .optional(),
  })
  .strict();
