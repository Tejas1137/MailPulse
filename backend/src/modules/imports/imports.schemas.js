import { z } from 'zod';
import {
  CONTACT_IMPORT_MODES,
  DEFAULT_BATCH_SIZE,
  IMPORT_STATUSES,
  IMPORT_TYPES,
} from './imports.constants';

export const uuidParamSchema = z.string().uuid('Invalid identifier format.');

export const importTypeParamSchema = z.enum(IMPORT_TYPES);

export const uploadImportBodySchema = z
  .object({
    type: z.enum(IMPORT_TYPES),
  })
  .strict();

export const columnMappingSchema = z
  .record(z.string().trim().min(1).max(120), z.string().trim().min(1).max(150).nullable())
  .refine((obj) => Object.keys(obj).length <= 100, 'Too many mapped columns.');

export const importConfigSchema = z
  .object({
    // CONTACTS
    mode: z.enum(CONTACT_IMPORT_MODES).default('CREATE_AND_UPDATE'),
    defaultConsentStatus: z.enum(['UNKNOWN', 'DENIED', 'GRANTED']).default('UNKNOWN'),
    defaultConsentSource: z.string().trim().max(100).nullable().optional(),
    batchSize: z.coerce.number().int().min(10).max(500).default(DEFAULT_BATCH_SIZE),

    // LIST_MEMBERS
    listId: z.string().uuid('Invalid list ID format.').optional(),
    createMissingContacts: z.boolean().default(false),

    // TAG_ASSIGNMENTS
    tagId: z.string().uuid('Invalid tag ID format.').optional(),
    createTagsFromFile: z.boolean().default(false),

    // CUSTOM_FIELDS
    skipExistingKeys: z.boolean().default(true),
  })
  .strict()
  .default({});

export const validateImportBodySchema = z
  .object({
    columnMapping: columnMappingSchema,
    config: importConfigSchema.optional(),
  })
  .strict();

export const confirmImportBodySchema = z
  .object({
    columnMapping: columnMappingSchema,
    config: importConfigSchema.optional(),
  })
  .strict();

export const listImportsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    type: z.enum(IMPORT_TYPES).optional(),
    status: z.enum(IMPORT_STATUSES).optional(),
  })
  .strict();

export const listImportErrorsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    format: z.enum(['json', 'csv']).default('json'),
    errorCode: z.string().trim().max(60).optional(),
    search: z.string().trim().max(255).optional(),
  })
  .strict();

export const sampleTemplateQuerySchema = z
  .object({
    format: z.enum(['csv', 'xlsx']).default('csv'),
  })
  .strict();
