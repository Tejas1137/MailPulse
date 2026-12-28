import { z } from 'zod';

function emptyToUndefined(value) {
  if (typeof value === 'string' && value.trim() === '') {
    return undefined;
  }
  return value;
}

const optionalNonEmptyString = z.preprocess(
  emptyToUndefined,
  z.string().min(1).optional(),
);

const optionalBooleanString = z.preprocess(
  (value) => {
    const normalized = emptyToUndefined(value);
    if (normalized === undefined) return undefined;
    if (typeof normalized === 'boolean') return normalized;
    if (typeof normalized === 'string') {
      const lower = normalized.trim().toLowerCase();
      if (lower === 'true' || lower === '1') return true;
      if (lower === 'false' || lower === '0') return false;
    }
    return normalized;
  },
  z.boolean().optional(),
);

const optionalPositiveInt = (defaultValue) =>
  z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().positive().default(defaultValue),
  );

const envSchema = z
  .object({
    // Core runtime configuration
    NODE_ENV: z.preprocess(
      emptyToUndefined,
      z.enum(['development', 'test', 'production']).default('development'),
    ),
    PORT: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1).max(65535).default(4000),
    ),
    FRONTEND_URL: z.preprocess(
      emptyToUndefined,
      z.string().min(1).default('http://localhost:3000'),
    ),

    // Database
    DATABASE_URL: optionalNonEmptyString,
    SHADOW_DATABASE_URL: optionalNonEmptyString,

    // Redis / BullMQ
    REDIS_HOST: z.preprocess(
      emptyToUndefined,
      z.string().min(1).default('localhost'),
    ),
    REDIS_PORT: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1).max(65535).default(6379),
    ),
    REDIS_PASSWORD: optionalNonEmptyString,

    // Legacy / backward-compatible JWT secret (preserved)
    JWT_SECRET: optionalNonEmptyString,

    // Future authentication & security variables (optional until auth is enabled)
    JWT_ACCESS_SECRET: optionalNonEmptyString,
    JWT_REFRESH_SECRET: optionalNonEmptyString,
    JWT_ACCESS_EXPIRES_IN: z.preprocess(
      emptyToUndefined,
      z.string().min(1).default('15m'),
    ),
    JWT_REFRESH_EXPIRES_IN: z.preprocess(
      emptyToUndefined,
      z.string().min(1).default('7d'),
    ),
    JWT_ISSUER: z.preprocess(
      emptyToUndefined,
      z.string().min(1).default('email-marketing-saas'),
    ),
    JWT_AUDIENCE: z.preprocess(
      emptyToUndefined,
      z.string().min(1).default('email-marketing-saas-client'),
    ),
    TOKEN_HASH_SECRET: optionalNonEmptyString,

    // Cookie configuration
    COOKIE_NAME: z.preprocess(
      emptyToUndefined,
      z.string().min(1).default('refresh_token'),
    ),
    COOKIE_SECURE: optionalBooleanString,
    COOKIE_SAME_SITE: z.preprocess(
      (value) => {
        const normalized = emptyToUndefined(value);
        return typeof normalized === 'string'
          ? normalized.trim().toLowerCase()
          : normalized;
      },
      z.enum(['lax', 'strict', 'none']).default('lax'),
    ),
    COOKIE_DOMAIN: optionalNonEmptyString,

    // Auth token TTLs
    EMAIL_VERIFY_TOKEN_TTL_HOURS: optionalPositiveInt(24),
    PASSWORD_RESET_TOKEN_TTL_MINUTES: optionalPositiveInt(30),
    INVITATION_TOKEN_TTL_DAYS: optionalPositiveInt(7),

    // Transactional email configuration (separate from marketing campaign queues)
    TRANSACTIONAL_EMAIL_PROVIDER: z.preprocess(
      (value) => {
        const normalized = emptyToUndefined(value);
        return typeof normalized === 'string'
          ? normalized.trim().toLowerCase()
          : normalized;
      },
      z.enum(['none', 'resend']).default('none'),
    ),
    RESEND_API_KEY: optionalNonEmptyString,
    RESEND_API_TIMEOUT_MS: optionalPositiveInt(10000),
    TRANSACTIONAL_EMAIL_FROM: z.preprocess(
      emptyToUndefined,
      z.string().trim().email('TRANSACTIONAL_EMAIL_FROM must be a valid email address.').optional(),
    ),
    TRANSACTIONAL_EMAIL_FROM_NAME: z.preprocess(
      emptyToUndefined,
      z.string().trim().min(1).max(120).default('MailPulse SaaS'),
    ),
    EMAIL_VERIFICATION_URL: z.preprocess(
      emptyToUndefined,
      z.string().trim().url('EMAIL_VERIFICATION_URL must be a valid URL.').optional(),
    ),
    PASSWORD_RESET_URL: z.preprocess(
      emptyToUndefined,
      z.string().trim().url('PASSWORD_RESET_URL must be a valid URL.').optional(),
    ),
    INVITATION_ACCEPT_URL: z.preprocess(
      emptyToUndefined,
      z.string().trim().url('INVITATION_ACCEPT_URL must be a valid URL.').optional(),
    ),

    // Database-backed image storage configuration (MySQL LONGBLOB; no R2/S3 required)
    STORAGE_PROVIDER: z.preprocess(
      (value) => {
        const normalized = emptyToUndefined(value);
        return typeof normalized === 'string'
          ? normalized.trim().toLowerCase()
          : normalized;
      },
      z.enum(['database']).default('database'),
    ),
    STORAGE_PUBLIC_BASE_URL: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .trim()
        .url('STORAGE_PUBLIC_BASE_URL must be a valid URL.')
        .refine((val) => /^https?:\/\//i.test(val), {
          message: 'STORAGE_PUBLIC_BASE_URL must use http:// or https://.',
        })
        .optional(),
    ),
    STORAGE_MAX_FILE_SIZE_BYTES: optionalPositiveInt(5 * 1024 * 1024),

    // Email verification provider configuration (provider-independent; keys never exposed to frontend)
    EMAIL_VERIFIER_PROVIDER: z.preprocess(
      (value) => {
        const normalized = emptyToUndefined(value);
        return typeof normalized === 'string'
          ? normalized.trim().toLowerCase()
          : normalized;
      },
      z.enum(['none', 'zerobounce']).default('none'),
    ),
    EMAIL_VERIFIER_API_KEY: optionalNonEmptyString,
    EMAIL_VERIFIER_TIMEOUT_MS: optionalPositiveInt(10000),
    EMAIL_VERIFIER_FRESHNESS_DAYS: optionalPositiveInt(30),

    // Phase 10B: Own SMTP server (Postfix + OpenDKIM) — disabled by default for production safety
    SMTP_ENABLED: optionalBooleanString,
    SMTP_HOST: optionalNonEmptyString,
    SMTP_PORT: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1).max(65535).default(587),
    ),
    SMTP_SECURE: optionalBooleanString,
    SMTP_USER: optionalNonEmptyString,
    SMTP_PASSWORD: optionalNonEmptyString,
    SMTP_CONNECTION_TIMEOUT: optionalPositiveInt(10000),
    SMTP_GREETING_TIMEOUT: optionalPositiveInt(10000),
    SMTP_SOCKET_TIMEOUT: optionalPositiveInt(30000),
    SMTP_MAX_CONNECTIONS: optionalPositiveInt(5),
    SMTP_MAX_MESSAGES: optionalPositiveInt(100),
    SMTP_FROM_NAME: optionalNonEmptyString,
    SMTP_FROM_EMAIL: z.preprocess(
      emptyToUndefined,
      z.string().trim().email('SMTP_FROM_EMAIL must be a valid email address.').optional(),
    ),
    SMTP_REPLY_TO: z.preprocess(
      emptyToUndefined,
      z.string().trim().email('SMTP_REPLY_TO must be a valid email address.').optional(),
    ),

    // Campaign rate limits, warm-up, unsubscribe & signed webhook secrets
    CAMPAIGN_ORG_MAX_PER_HOUR: optionalPositiveInt(500),
    CAMPAIGN_SMTP_MAX_PER_MINUTE: optionalPositiveInt(30),
    CAMPAIGN_DOMAIN_MAX_PER_MINUTE: optionalPositiveInt(10),
    CAMPAIGN_DAILY_QUOTA: optionalPositiveInt(2000),
    CAMPAIGN_SEND_DELAY_MS: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(0).max(60000).default(500),
    ),
    CAMPAIGN_WORKER_CONCURRENCY: optionalPositiveInt(2),
    CAMPAIGN_WARMUP_ENABLED: optionalBooleanString,
    CAMPAIGN_WARMUP_DAILY_LIMIT: optionalPositiveInt(100),
    UNSUBSCRIBE_BASE_URL: optionalNonEmptyString,
    UNSUBSCRIBE_API_BASE_URL: optionalNonEmptyString,
    UNSUBSCRIBE_TOKEN_SECRET: optionalNonEmptyString,
    DELIVERY_EVENT_WEBHOOK_SECRET: optionalNonEmptyString,
    TRACKING_TOKEN_SECRET: optionalNonEmptyString,
    TRACKING_BASE_URL: optionalNonEmptyString,
    SOFT_BOUNCE_SUPPRESSION_THRESHOLD: optionalPositiveInt(3),
    EVENT_RETENTION_DAYS: optionalPositiveInt(365),
  })
  .superRefine((env, ctx) => {
    if (env.COOKIE_SAME_SITE === 'none' && env.COOKIE_SECURE === false) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['COOKIE_SECURE'],
        message: 'COOKIE_SECURE must be true when COOKIE_SAME_SITE is set to "none".',
      });
    }

    if (
      env.NODE_ENV === 'production' &&
      env.TRANSACTIONAL_EMAIL_PROVIDER === 'resend'
    ) {
      if (!env.RESEND_API_KEY) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['RESEND_API_KEY'],
          message:
            'RESEND_API_KEY is required in production when TRANSACTIONAL_EMAIL_PROVIDER is "resend".',
        });
      }
      if (!env.TRANSACTIONAL_EMAIL_FROM) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['TRANSACTIONAL_EMAIL_FROM'],
          message:
            'TRANSACTIONAL_EMAIL_FROM is required in production when TRANSACTIONAL_EMAIL_PROVIDER is "resend".',
        });
      }
    }

    if (
      env.NODE_ENV === 'production' &&
      env.STORAGE_PUBLIC_BASE_URL &&
      !/^https:\/\//i.test(env.STORAGE_PUBLIC_BASE_URL)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['STORAGE_PUBLIC_BASE_URL'],
        message: 'STORAGE_PUBLIC_BASE_URL must use https:// in production.',
      });
    }
  });

/**
 * Validates environment variables without ever printing secret values.
 */
export function validateEnv(config) {
  const result = envSchema.safeParse(config);

  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }

  return result.data;
}
