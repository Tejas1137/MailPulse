function parseOptionalBoolean(value, fallback) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') return true;
    if (normalized === 'false' || normalized === '0') return false;
  }
  return fallback;
}

function emptyToUndefined(value) {
  if (typeof value === 'string' && value.trim() === '') {
    return undefined;
  }
  return value;
}

export default () => {
  const env = process.env.NODE_ENV || 'development';
  const isProduction = env === 'production';

  return {
    env,
    port: parseInt(process.env.PORT, 10) || 4000,
    frontendUrl: process.env.FRONTEND_URL || 'http://localhost:3000',
    apiPrefix: 'api/v1',
    database: {
      url: process.env.DATABASE_URL || '',
    },
    redis: {
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT, 10) || 6379,
      password: emptyToUndefined(process.env.REDIS_PASSWORD),
    },
    jwt: {
      // Preserved for backward compatibility with existing environment files.
      secret: emptyToUndefined(process.env.JWT_SECRET),
      accessSecret: emptyToUndefined(process.env.JWT_ACCESS_SECRET),
      refreshSecret: emptyToUndefined(process.env.JWT_REFRESH_SECRET),
      accessExpiresIn: emptyToUndefined(process.env.JWT_ACCESS_EXPIRES_IN) || '15m',
      refreshExpiresIn: emptyToUndefined(process.env.JWT_REFRESH_EXPIRES_IN) || '7d',
      issuer: emptyToUndefined(process.env.JWT_ISSUER) || 'email-marketing-saas',
      audience: emptyToUndefined(process.env.JWT_AUDIENCE) || 'email-marketing-saas-client',
    },
    security: {
      tokenHashSecret: emptyToUndefined(process.env.TOKEN_HASH_SECRET),
    },
    platformAdmin: {
      jwtSecret: emptyToUndefined(process.env.PLATFORM_ADMIN_JWT_SECRET),
      mfaEncryptionKey: emptyToUndefined(process.env.PLATFORM_ADMIN_MFA_ENCRYPTION_KEY),
    },
    cookies: {
      name: emptyToUndefined(process.env.COOKIE_NAME) || 'refresh_token',
      secure: parseOptionalBoolean(process.env.COOKIE_SECURE, isProduction),
      sameSite: (emptyToUndefined(process.env.COOKIE_SAME_SITE) || 'lax').toLowerCase(),
      domain: emptyToUndefined(process.env.COOKIE_DOMAIN),
    },
    authTokens: {
      emailVerifyTtlHours:
        parseInt(process.env.EMAIL_VERIFY_TOKEN_TTL_HOURS, 10) || 24,
      passwordResetTtlMinutes:
        parseInt(process.env.PASSWORD_RESET_TOKEN_TTL_MINUTES, 10) || 30,
      invitationTtlDays:
        parseInt(process.env.INVITATION_TOKEN_TTL_DAYS, 10) || 7,
    },
    transactionalEmail: {
      provider: (emptyToUndefined(process.env.TRANSACTIONAL_EMAIL_PROVIDER) || 'none').toLowerCase(),
      from: emptyToUndefined(process.env.TRANSACTIONAL_EMAIL_FROM),
      fromName: emptyToUndefined(process.env.TRANSACTIONAL_EMAIL_FROM_NAME) || 'MailPulse SaaS',
      resend: {
        apiKey: emptyToUndefined(process.env.RESEND_API_KEY),
        timeoutMs: parseInt(process.env.RESEND_API_TIMEOUT_MS, 10) || 10000,
      },
      urls: {
        emailVerification: emptyToUndefined(process.env.EMAIL_VERIFICATION_URL),
        passwordReset: emptyToUndefined(process.env.PASSWORD_RESET_URL),
        invitationAccept: emptyToUndefined(process.env.INVITATION_ACCEPT_URL),
      },
    },
    storage: {
      provider: 'database',
      publicBaseUrl: emptyToUndefined(process.env.STORAGE_PUBLIC_BASE_URL),
      maxFileSizeBytes:
        parseInt(process.env.STORAGE_MAX_FILE_SIZE_BYTES, 10) || 5 * 1024 * 1024,
    },
    emailVerifier: {
      provider: (emptyToUndefined(process.env.EMAIL_VERIFIER_PROVIDER) || 'none').toLowerCase(),
      apiKey: emptyToUndefined(process.env.EMAIL_VERIFIER_API_KEY),
      timeoutMs: parseInt(process.env.EMAIL_VERIFIER_TIMEOUT_MS, 10) || 10000,
      freshnessDays: parseInt(process.env.EMAIL_VERIFIER_FRESHNESS_DAYS, 10) || 30,
    },
    smtp: {
      enabled: parseOptionalBoolean(process.env.SMTP_ENABLED, false),
      host: emptyToUndefined(process.env.SMTP_HOST),
      port: parseInt(process.env.SMTP_PORT, 10) || 587,
      secure: parseOptionalBoolean(process.env.SMTP_SECURE, false),
      user: emptyToUndefined(process.env.SMTP_USER),
      password: emptyToUndefined(process.env.SMTP_PASSWORD),
      connectionTimeout: parseInt(process.env.SMTP_CONNECTION_TIMEOUT, 10) || 10000,
      greetingTimeout: parseInt(process.env.SMTP_GREETING_TIMEOUT, 10) || 10000,
      socketTimeout: parseInt(process.env.SMTP_SOCKET_TIMEOUT, 10) || 30000,
      maxConnections: parseInt(process.env.SMTP_MAX_CONNECTIONS, 10) || 5,
      maxMessages: parseInt(process.env.SMTP_MAX_MESSAGES, 10) || 100,
      fromName: emptyToUndefined(process.env.SMTP_FROM_NAME),
      fromEmail: emptyToUndefined(process.env.SMTP_FROM_EMAIL),
      replyTo: emptyToUndefined(process.env.SMTP_REPLY_TO),
    },
    campaignSending: {
      orgMaxPerHour: parseInt(process.env.CAMPAIGN_ORG_MAX_PER_HOUR, 10) || 500,
      smtpMaxPerMinute: parseInt(process.env.CAMPAIGN_SMTP_MAX_PER_MINUTE, 10) || 30,
      domainMaxPerMinute: parseInt(process.env.CAMPAIGN_DOMAIN_MAX_PER_MINUTE, 10) || 10,
      dailyQuota: parseInt(process.env.CAMPAIGN_DAILY_QUOTA, 10) || 2000,
      sendDelayMs: Math.max(0, parseInt(process.env.CAMPAIGN_SEND_DELAY_MS, 10) || 500),
      workerConcurrency: parseInt(process.env.CAMPAIGN_WORKER_CONCURRENCY, 10) || 2,
      warmupEnabled: parseOptionalBoolean(process.env.CAMPAIGN_WARMUP_ENABLED, false),
      warmupDailyLimit: parseInt(process.env.CAMPAIGN_WARMUP_DAILY_LIMIT, 10) || 100,
      unsubscribeBaseUrl:
        emptyToUndefined(process.env.UNSUBSCRIBE_BASE_URL) ||
        `${process.env.FRONTEND_URL || 'http://localhost:3000'}/unsubscribe`,
      unsubscribeApiBaseUrl:
        emptyToUndefined(process.env.UNSUBSCRIBE_API_BASE_URL) ||
        `http://localhost:${parseInt(process.env.PORT, 10) || 4000}/api/v1/public/unsubscribe`,
      unsubscribeTokenSecret: emptyToUndefined(process.env.UNSUBSCRIBE_TOKEN_SECRET),
      deliveryEventWebhookSecret: emptyToUndefined(process.env.DELIVERY_EVENT_WEBHOOK_SECRET),
      trackingTokenSecret: emptyToUndefined(process.env.TRACKING_TOKEN_SECRET),
      trackingBaseUrl:
        emptyToUndefined(process.env.TRACKING_BASE_URL) ||
        `http://localhost:${parseInt(process.env.PORT, 10) || 4000}/api/v1/public/track`,
      softBounceSuppressionThreshold:
        parseInt(process.env.SOFT_BOUNCE_SUPPRESSION_THRESHOLD, 10) || 3,
      eventRetentionDays: parseInt(process.env.EVENT_RETENTION_DAYS, 10) || 365,
    },
  };
};
