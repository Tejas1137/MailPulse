import { z } from 'zod';
import {
  MAX_BATCH_EMAILS,
  VERIFICATION_STATUSES,
} from './email-verifier.constants';

export const uuidParamSchema = z.string().uuid('Invalid identifier format.');

export const checkSingleEmailSchema = z
  .object({
    email: z
      .string({ required_error: 'Email address is required.' })
      .trim()
      .toLowerCase()
      .min(3, 'Invalid email address.')
      .max(255, 'Email address must be 255 characters or fewer.')
      .email('Invalid email address format.'),
    forceRecheck: z.boolean().optional().default(false),
  })
  .strict();

export const createVerificationBatchSchema = z
  .object({
    filename: z.string().trim().max(255).optional(),
    emails: z
      .array(z.string().trim().min(1).max(255))
      .min(1, 'Provide at least one email address.')
      .max(MAX_BATCH_EMAILS, `Maximum ${MAX_BATCH_EMAILS} emails per batch.`),
  })
  .strict();

export const uploadVerificationFileBodySchema = z
  .object({
    filename: z.string().trim().max(255).optional(),
    emailColumn: z.string().trim().max(255).optional(),
  })
  .passthrough();

export const listBatchesQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    status: z
      .enum(['QUEUED', 'PROCESSING', 'COMPLETED', 'COMPLETED_WITH_ERRORS', 'FAILED'])
      .optional(),
  })
  .strict();

export const listResultsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().trim().max(255).optional(),
    status: z.enum(VERIFICATION_STATUSES).optional(),
    format: z.enum(['json', 'csv']).default('json'),
  })
  .strict();
