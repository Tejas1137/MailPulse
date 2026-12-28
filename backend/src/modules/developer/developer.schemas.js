import { z } from 'zod';
import { API_KEY_SCOPES, WEBHOOK_EVENTS } from './developer.constants';

export const uuidParamSchema = z.string().uuid('Invalid identifier format.');

export const createApiKeySchema = z
  .object({
    name: z.string().trim().min(2, 'Key name must be at least 2 characters.').max(120),
    scopes: z.array(z.enum(API_KEY_SCOPES)).min(1, 'Select at least one scope.').max(API_KEY_SCOPES.length),
    expiresAt: z.string().datetime({ offset: true }).nullable().optional(),
  })
  .strict();

export const createWebhookSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    url: z.string().trim().min(8).max(1024),
    events: z.array(z.enum(WEBHOOK_EVENTS)).min(1, 'Select at least one event.').max(WEBHOOK_EVENTS.length),
  })
  .strict();

export const updateWebhookSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    url: z.string().trim().min(8).max(1024).optional(),
    events: z.array(z.enum(WEBHOOK_EVENTS)).min(1).max(WEBHOOK_EVENTS.length).optional(),
  })
  .strict()
  .refine((d) => Object.keys(d).length > 0, {
    message: 'At least one field must be provided for update.',
  });

export const paginationQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();
