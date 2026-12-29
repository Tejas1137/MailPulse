import { z } from 'zod';
import {
  isLoopbackHost,
  isWeakOrPlaceholderSecret,
  resolveCorsOrigins,
  resolveTrustProxy,
} from './security-http.util';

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
    FRONTEND_URL: optionalNonEmptyString,
    TRUST_PROXY: optionalNonEmptyString,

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

    // Super Admin platform auth & MFA secrets (dedicated, never reuse customer JWT keys)
    PLATFORM_ADMIN_JWT_SECRET: optionalNonEmptyString,
    PLATFORM_ADMIN_MFA_ENCRYPTION_KEY: optionalNonEmptyString,

    // Optional Swagger opt-in (disabled automatically in production unless explicitly set to true)
    ENABLE_SWAGGER: optionalBooleanString,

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

    if (env.TRUST_PROXY !== undefined) {
      try {
        resolveTrustProxy(env.TRUST_PROXY);
      } catch (err) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['TRUST_PROXY'],
          message: err.message,
        });
      }
    }

    if (
      env.PLATFORM_ADMIN_JWT_SECRET &&
      env.PLATFORM_ADMIN_JWT_SECRET.trim().length < 32
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['PLATFORM_ADMIN_JWT_SECRET'],
        message: 'PLATFORM_ADMIN_JWT_SECRET must be at least 32 characters when configured.',
      });
    }

    if (
      env.PLATFORM_ADMIN_MFA_ENCRYPTION_KEY &&
      env.PLATFORM_ADMIN_MFA_ENCRYPTION_KEY.trim().length < 32
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['PLATFORM_ADMIN_MFA_ENCRYPTION_KEY'],
        message: 'PLATFORM_ADMIN_MFA_ENCRYPTION_KEY must be at least 32 characters when configured.',
      });
    }

    if (env.NODE_ENV === 'production') {
      try {
        resolveCorsOrigins(env.FRONTEND_URL, 'production');
      } catch (err) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['FRONTEND_URL'],
          message: err.message,
        });
      }

      const dbUrl = String(env.DATABASE_URL || '').trim();
      if (!dbUrl) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['DATABASE_URL'],
          message: 'DATABASE_URL is required in production.',
        });
      } else {
        try {
          const parsedDb = new URL(dbUrl);
          if (parsedDb.protocol !== 'mysql:') {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['DATABASE_URL'],
              message: 'DATABASE_URL must use mysql:// protocol in production (only mysql:// is supported by Prisma 6).',
            });
          }
          if (/email_saas_user:email_saas_password/i.test(dbUrl)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['DATABASE_URL'],
              message: 'DATABASE_URL must not use default example credentials in production.',
            });
          }
        } catch {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['DATABASE_URL'],
            message: 'DATABASE_URL must be a valid MySQL connection URL in production.',
          });
        }
      }

      const requiredProdSecrets = [
        ['JWT_ACCESS_SECRET', 32],
        ['JWT_REFRESH_SECRET', 32],
        ['TOKEN_HASH_SECRET', 32],
      ];
      for (const [key, minLen] of requiredProdSecrets) {
        const val = String(env[key] || '').trim();
        if (!val || val.length < minLen) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [key],
            message: `${key} is required in production (minimum ${minLen} characters).`,
          });
        } else if (isWeakOrPlaceholderSecret(val)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [key],
            message: `${key} must not use a weak or placeholder value in production.`,
          });
        }
      }

      // Optional secrets must still be strong if configured in production.
      const optionalStrongProdSecrets = [
        'PLATFORM_ADMIN_JWT_SECRET',
        'PLATFORM_ADMIN_MFA_ENCRYPTION_KEY',
        'UNSUBSCRIBE_TOKEN_SECRET',
        'DELIVERY_EVENT_WEBHOOK_SECRET',
        'TRACKING_TOKEN_SECRET',
      ];
      for (const key of optionalStrongProdSecrets) {
        const val = String(env[key] || '').trim();
        if (!val) continue;
        if (val.length < 32) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [key],
            message: `${key} must be at least 32 characters when configured in production.`,
          });
        } else if (isWeakOrPlaceholderSecret(val)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [key],
            message: `${key} must not use a weak or placeholder value in production.`,
          });
        }
      }

      // Require REDIS_PASSWORD for non-loopback Redis hosts in production.
      if (!isLoopbackHost(env.REDIS_HOST)) {
        const redisPass = String(env.REDIS_PASSWORD || '').trim();
        if (!redisPass) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['REDIS_PASSWORD'],
            message: 'REDIS_PASSWORD is required in production when REDIS_HOST is non-loopback.',
          });
        } else if (isWeakOrPlaceholderSecret(redisPass)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['REDIS_PASSWORD'],
            message: 'REDIS_PASSWORD must not use a weak or placeholder value in production.',
          });
        }
      }

      // Require campaign signing/tracking secrets ONLY when SMTP sending is enabled in production.
      if (env.SMTP_ENABLED === true) {
        if (!env.SMTP_HOST) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['SMTP_HOST'],
            message: 'SMTP_HOST is required in production when SMTP_ENABLED=true.',
          });
        }
        if (!env.SMTP_FROM_EMAIL) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['SMTP_FROM_EMAIL'],
            message: 'SMTP_FROM_EMAIL is required in production when SMTP_ENABLED=true.',
          });
        }
        for (const key of ['UNSUBSCRIBE_TOKEN_SECRET', 'TRACKING_TOKEN_SECRET']) {
          const val = String(env[key] || '').trim();
          if (!val || val.length < 32) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: [key],
              message: `${key} is required in production when SMTP_ENABLED=true (minimum 32 characters).`,
            });
          }
        }
      }

      // Reject secret reuse across distinct security purposes.
      const distinctSecretKeys = [
        'JWT_ACCESS_SECRET',
        'JWT_REFRESH_SECRET',
        'TOKEN_HASH_SECRET',
        'PLATFORM_ADMIN_JWT_SECRET',
        'PLATFORM_ADMIN_MFA_ENCRYPTION_KEY',
        'UNSUBSCRIBE_TOKEN_SECRET',
        'DELIVERY_EVENT_WEBHOOK_SECRET',
        'TRACKING_TOKEN_SECRET',
      ];
      const seenValues = new Map();
      for (const key of distinctSecretKeys) {
        const val = String(env[key] || '').trim();
        if (!val) continue;
        const priorKey = seenValues.get(val);
        if (priorKey) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [key],
            message: `${key} must not reuse the same secret value as ${priorKey}.`,
          });
        } else {
          seenValues.set(val, key);
        }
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
