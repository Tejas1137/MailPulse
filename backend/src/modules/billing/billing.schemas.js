import { z } from 'zod';
import { SUPPORTED_CURRENCIES, USAGE_METRICS } from './billing.constants';

const CURRENCY_ENUM = z.enum(SUPPORTED_CURRENCIES);
const INTERVAL_ENUM = z.enum(['MONTHLY', 'ANNUAL']);
const METRIC_ENUM = z.enum(Object.values(USAGE_METRICS));

export const planCodeParamSchema = z
  .string()
  .trim()
  .min(2)
  .max(50)
  .transform((v) => v.toUpperCase());

export const uuidParamSchema = z.string().uuid('Invalid identifier format.');

export const billingProfileUpdateSchema = z
  .object({
    billingName: z.string().trim().max(180).nullable().optional(),
    billingEmail: z.string().trim().email('Invalid billing email.').max(255).nullable().optional(),
    country: z
      .string()
      .trim()
      .regex(/^[A-Za-z]{2}$/, 'Country must be a 2-letter ISO code (e.g., US, IN, GB).')
      .transform((v) => v.toUpperCase())
      .nullable()
      .optional(),
    addressLine1: z.string().trim().max(200).nullable().optional(),
    addressLine2: z.string().trim().max(200).nullable().optional(),
    city: z.string().trim().max(100).nullable().optional(),
    state: z.string().trim().max(100).nullable().optional(),
    postalCode: z.string().trim().max(32).nullable().optional(),
    taxId: z.string().trim().max(64).nullable().optional(),
    currency: CURRENCY_ENUM.optional(),
    language: z.string().trim().min(2).max(16).optional(),
    timezone: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .refine((tz) => {
        try {
          new Intl.DateTimeFormat('en-US', { timeZone: tz });
          return true;
        } catch {
          return false;
        }
      }, 'Invalid IANA timezone identifier.')
      .optional(),
  })
  .strict();

export const requestPlanChangeSchema = z
  .object({
    planCode: z
      .string()
      .trim()
      .min(2)
      .max(50)
      .transform((v) => v.toUpperCase()),
    billingInterval: INTERVAL_ENUM.default('MONTHLY'),
    currency: CURRENCY_ENUM.optional(),
    notes: z.string().trim().max(500).optional(),
  })
  .strict();

export const cancelSubscriptionSchema = z
  .object({
    immediate: z.boolean().default(false),
    reason: z.string().trim().max(500).optional(),
  })
  .strict();

export const initDevSubscriptionSchema = z
  .object({
    planCode: z
      .string()
      .trim()
      .min(2)
      .max(50)
      .transform((v) => v.toUpperCase())
      .default('FREE'),
    billingInterval: INTERVAL_ENUM.default('MONTHLY'),
    currency: CURRENCY_ENUM.optional(),
    startTrial: z.boolean().default(false),
    trialDays: z.number().int().min(1).max(60).default(14),
  })
  .strict();

export const usageHistoryQuerySchema = z.object({
  metricKey: METRIC_ENUM.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const invoiceListQuerySchema = z.object({
  status: z.enum(['DRAFT', 'OPEN', 'PAID', 'VOID', 'UNCOLLECTIBLE']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
