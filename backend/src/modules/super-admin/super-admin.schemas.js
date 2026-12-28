import { z } from 'zod';

export const uuidParamSchema = z.string().uuid('Invalid identifier format.');

export const superAdminLoginSchema = z
  .object({
    email: z.string().trim().email('Valid email is required.').max(255),
    password: z.string().min(1, 'Password is required.').max(256),
  })
  .strict();

export const mfaStartEnrollmentSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required.').max(256),
  })
  .strict();

export const mfaConfirmEnrollmentSchema = z
  .object({
    code: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'Enter a valid 6-digit authenticator code.'),
  })
  .strict();

export const mfaVerifyChallengeSchema = z
  .object({
    challengeToken: z.string().trim().min(20, 'Invalid MFA challenge token.').max(256),
    code: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'Enter a valid 6-digit authenticator code.')
      .optional(),
    recoveryCode: z
      .string()
      .trim()
      .min(8, 'Enter a valid recovery code.')
      .max(32)
      .optional(),
  })
  .strict()
  .refine((v) => Boolean(v.code) !== Boolean(v.recoveryCode), {
    message: 'Provide either a 6-digit authenticator code or a recovery code.',
  });

export const mfaRegenerateRecoverySchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required.').max(256),
    code: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'Enter a valid 6-digit authenticator code.'),
  })
  .strict();

export const mfaDisableSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required.').max(256),
    code: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'Enter a valid 6-digit authenticator code.')
      .optional(),
    recoveryCode: z
      .string()
      .trim()
      .min(8, 'Enter a valid recovery code.')
      .max(32)
      .optional(),
  })
  .strict()
  .refine((v) => Boolean(v.code) !== Boolean(v.recoveryCode), {
    message: 'Provide either a 6-digit authenticator code or a recovery code.',
  });

export const adminActionReasonSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(5, 'Please provide a clear reason (at least 5 characters) for the audit log.')
      .max(500),
  })
  .strict();

export const dashboardQuerySchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
});

export const listOrganizationsQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  status: z.enum(['ACTIVE', 'SUSPENDED', 'TRIAL', 'PAST_DUE', 'CANCELED']).optional(),
  planTier: z.string().trim().max(50).optional(),
  sortBy: z.enum(['createdAt', 'name']).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const listUsersQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  status: z.enum(['ACTIVE', 'SUSPENDED', 'INVITED', 'DISABLED']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const listCampaignsQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  status: z.string().trim().max(40).optional(),
  organizationId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const listAbuseQuerySchema = z.object({
  category: z.enum(['all', 'bounces', 'complaints', 'unsubscribes', 'suppressions', 'auth_failures']).default('all'),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const listAuditLogsQuerySchema = z.object({
  action: z.string().trim().max(100).optional(),
  targetType: z.string().trim().max(60).optional(),
  platformAdminId: z.string().uuid().optional(),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
