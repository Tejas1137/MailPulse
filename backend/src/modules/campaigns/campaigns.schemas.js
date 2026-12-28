import { z } from 'zod';
import {
  CAMPAIGN_RECIPIENT_SOURCES,
  CAMPAIGN_STATUSES,
  CAMPAIGN_TYPES,
} from './campaigns.constants';

export const uuidParamSchema = z.string().uuid('Invalid identifier format.');

const optionalTrimmedString = (max) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((val) => {
      if (val === undefined) return undefined;
      if (val === null || val === '') return null;
      return val;
    });

const optionalEmail = z
  .string()
  .trim()
  .toLowerCase()
  .max(255)
  .nullable()
  .optional()
  .transform((val) => {
    if (val === undefined) return undefined;
    if (val === null || val === '') return null;
    return val;
  })
  .refine(
    (val) => val === undefined || val === null || z.string().email().safeParse(val).success,
    'Invalid email address format.',
  );

export const recipientConfigSchema = z
  .object({
    listId: z.string().uuid('Invalid contact list ID.').nullable().optional(),
    segmentId: z.string().uuid('Invalid segment ID.').nullable().optional(),
    includeCatchAll: z.boolean().optional().default(true),
  })
  .strict();

export const createCampaignSchema = z
  .object({
    name: z
      .string({ required_error: 'Campaign name is required.' })
      .trim()
      .min(1, 'Campaign name is required.')
      .max(150, 'Campaign name must be 150 characters or fewer.'),
    subject: optionalTrimmedString(255),
    previewText: optionalTrimmedString(255),
    fromName: optionalTrimmedString(120),
    fromEmail: optionalEmail,
    replyToEmail: optionalEmail,
    campaignType: z.enum(CAMPAIGN_TYPES).optional().default('REGULAR'),
    recipientSource: z.enum(CAMPAIGN_RECIPIENT_SOURCES).optional().default('ALL_CONTACTS'),
    recipientConfig: recipientConfigSchema.nullable().optional(),
    templateId: z.string().uuid('Invalid template ID.').nullable().optional(),
    idempotencyKey: z.string().trim().min(1).max(128).optional(),
  })
  .strict();

export const updateCampaignSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Campaign name cannot be empty.')
      .max(150, 'Campaign name must be 150 characters or fewer.')
      .optional(),
    subject: optionalTrimmedString(255),
    previewText: optionalTrimmedString(255),
    fromName: optionalTrimmedString(120),
    fromEmail: optionalEmail,
    replyToEmail: optionalEmail,
    campaignType: z.enum(CAMPAIGN_TYPES).optional(),
    recipientSource: z.enum(CAMPAIGN_RECIPIENT_SOURCES).optional(),
    recipientConfig: recipientConfigSchema.nullable().optional(),
    templateId: z.string().uuid('Invalid template ID.').nullable().optional(),
    // Optional optimistic concurrency token to prevent overwriting concurrent updates
    expectedVersion: z.coerce.number().int().min(1).optional(),
    // Only DRAFT is accepted directly on PATCH; READY must go through POST /validate.
    status: z.enum(['DRAFT']).optional(),
  })
  .strict()
  .refine((data) => {
    const keys = Object.keys(data).filter((k) => k !== 'expectedVersion');
    return keys.length > 0;
  }, { message: 'At least one updatable field must be provided.' });

export const listCampaignsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().trim().max(150).optional(),
    status: z.enum(CAMPAIGN_STATUSES).optional(),
    campaignType: z.enum(CAMPAIGN_TYPES).optional(),
  })
  .strict();

export const previewCampaignRecipientsSchema = z
  .object({
    recipientSource: z.enum(CAMPAIGN_RECIPIENT_SOURCES).optional(),
    recipientConfig: recipientConfigSchema.nullable().optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(15),
    search: z.string().trim().max(255).optional(),
    bucket: z.enum(['ALL', 'ELIGIBLE', 'VALID', 'CATCH_ALL', 'EXCLUDED']).optional().default('ALL'),
  })
  .strict();

export const listCampaignRecipientsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().trim().max(255).optional(),
    bucket: z.enum(['ALL', 'ELIGIBLE', 'VALID', 'CATCH_ALL', 'EXCLUDED']).optional().default('ALL'),
  })
  .strict();

export const validateCampaignBodySchema = z
  .object({
    markReady: z.boolean().optional().default(false),
    expectedVersion: z.coerce.number().int().min(1).optional(),
  })
  .strict();
