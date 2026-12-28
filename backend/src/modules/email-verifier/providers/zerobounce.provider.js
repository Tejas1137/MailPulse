import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { EmailVerificationProviderContract } from './email-verification-provider.contract';

const ZEROBOUNCE_VALIDATE_URL = 'https://api.zerobounce.net/v2/validate';

const STATUS_MAP = Object.freeze({
  valid: 'VALID',
  invalid: 'INVALID',
  'catch-all': 'CATCH_ALL',
  catch_all: 'CATCH_ALL',
  unknown: 'UNKNOWN',
  spamtrap: 'SPAMTRAP',
  abuse: 'ABUSE',
  do_not_mail: 'DO_NOT_MAIL',
});

const SUB_STATUS_MAP = Object.freeze({
  '': 'NONE',
  none: 'NONE',
  disposable: 'DISPOSABLE',
  role_based: 'ROLE_BASED',
  role_based_catch_all: 'ROLE_BASED_CATCH_ALL',
  global_suppression: 'GLOBAL_SUPPRESSION',
  toxic: 'TOXIC',
  possible_trap: 'POSSIBLE_TRAP',
  mailbox_not_found: 'MAILBOX_NOT_FOUND',
  failed_syntax_check: 'FAILED_SYNTAX_CHECK',
  no_dns_entries: 'NO_DNS_ENTRIES',
  greylisted: 'GREYLISTED',
  antispam_system: 'ANTISPAM_SYSTEM',
  mail_server_did_not_respond: 'MAIL_SERVER_DID_NOT_RESPOND',
  timeout_exceeded: 'TIMEOUT_EXCEEDED',
  mailbox_quota_exceeded: 'MAILBOX_QUOTA_EXCEEDED',
});

export function mapZeroBounceStatus(rawStatus) {
  const key = String(rawStatus || '').trim().toLowerCase();
  return STATUS_MAP[key] || 'UNKNOWN';
}

export function mapZeroBounceSubStatus(rawSubStatus) {
  const key = String(rawSubStatus || '').trim().toLowerCase();
  if (!key) return 'NONE';
  return SUB_STATUS_MAP[key] || 'OTHER';
}

function classifyZeroBounceBodyError(errorText) {
  const normalized = String(errorText || '').toLowerCase();
  if (/api[ _-]?key|invalid key|auth|unauthor|forbid|credit|quota|balance/.test(normalized)) {
    return {
      code: 'PROVIDER_AUTHENTICATION_FAILED',
      message:
        'Email verification provider authentication failed or the account has insufficient credits. Check EMAIL_VERIFIER_API_KEY and account status in backend/.env.',
    };
  }
  if (/rate|too many|limit/.test(normalized)) {
    return {
      code: 'PROVIDER_RATE_LIMITED',
      message: 'Email verification provider rate limit exceeded. Please retry shortly.',
    };
  }
  return {
    code: 'PROVIDER_UNAVAILABLE',
    message: 'Email verification provider returned an error. Please retry later.',
  };
}

@Injectable()
export class ZeroBounceProvider extends EmailVerificationProviderContract {
  constructor() {
    super();
    this.logger = new Logger(ZeroBounceProvider.name);
  }

  getName() {
    return 'zerobounce';
  }

  isConfigured(config) {
    return Boolean(config?.provider === 'zerobounce' && config?.apiKey);
  }

  async verifyEmail(normalizedEmail, config) {
    if (!this.isConfigured(config)) {
      throw new ServiceUnavailableException({
        code: 'PROVIDER_NOT_CONFIGURED',
        message:
          'Email verification provider is not configured. Set EMAIL_VERIFIER_PROVIDER and EMAIL_VERIFIER_API_KEY in backend environment variables.',
      });
    }

    const timeoutMs = config.timeoutMs || 10000;
    const maxAttempts = 2;
    let lastError = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const url = new URL(ZEROBOUNCE_VALIDATE_URL);
        url.searchParams.set('api_key', config.apiKey);
        url.searchParams.set('email', normalizedEmail);
        url.searchParams.set('ip_address', '');

        const res = await fetch(url.toString(), {
          method: 'GET',
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        });

        clearTimeout(timer);

        if (res.status === 401 || res.status === 403) {
          this.logger.warn(`ZeroBounce authentication failed (status=${res.status}).`);
          throw new ServiceUnavailableException({
            code: 'PROVIDER_AUTHENTICATION_FAILED',
            message:
              'Email verification provider authentication failed. Check EMAIL_VERIFIER_API_KEY in backend/.env.',
          });
        }

        if (res.status === 429) {
          lastError = new Error('PROVIDER_RATE_LIMITED');
          if (attempt < maxAttempts) {
            await new Promise((r) => setTimeout(r, 400 * attempt));
            continue;
          }
          this.logger.warn('ZeroBounce rate limit exceeded (status=429).');
          throw new ServiceUnavailableException({
            code: 'PROVIDER_RATE_LIMITED',
            message: 'Email verification provider rate limit exceeded. Please retry shortly.',
          });
        }

        if (res.status >= 500) {
          lastError = new Error(`PROVIDER_HTTP_${res.status}`);
          if (attempt < maxAttempts) {
            await new Promise((r) => setTimeout(r, 400 * attempt));
            continue;
          }
          this.logger.warn(`ZeroBounce temporarily unavailable (status=${res.status}).`);
          throw new ServiceUnavailableException({
            code: 'PROVIDER_UNAVAILABLE',
            message: 'Email verification provider is temporarily unavailable. Retry later.',
          });
        }

        if (!res.ok) {
          this.logger.warn(`ZeroBounce returned non-OK status=${res.status}.`);
          throw new ServiceUnavailableException({
            code: 'PROVIDER_UNAVAILABLE',
            message: 'Email verification provider rejected the request.',
          });
        }

        const data = await res.json();

        if (data && typeof data === 'object' && data.error) {
          const classified = classifyZeroBounceBodyError(data.error);
          this.logger.warn(`ZeroBounce returned error payload (code=${classified.code}).`);
          throw new ServiceUnavailableException(classified);
        }

        if (!data || typeof data !== 'object' || typeof data.status !== 'string' || !data.status.trim()) {
          this.logger.warn('ZeroBounce returned an unexpected response payload.');
          throw new ServiceUnavailableException({
            code: 'PROVIDER_UNAVAILABLE',
            message: 'Email verification provider returned an unexpected response.',
          });
        }

        const providerStatus = data.status.slice(0, 80);
        const providerSubStatus = data.sub_status ? String(data.sub_status).slice(0, 80) : null;

        return {
          provider: this.getName(),
          status: mapZeroBounceStatus(providerStatus),
          subStatus: mapZeroBounceSubStatus(providerSubStatus),
          providerStatus,
          providerSubStatus,
          sanitizedResponse: {
            status: providerStatus,
            sub_status: providerSubStatus,
            free_email: Boolean(data.free_email),
            mx_found: data.mx_found === 'true' || data.mx_found === true,
            smtp_provider: data.smtp_provider ? String(data.smtp_provider).slice(0, 80) : null,
            domain_age_days:
              data.domain_age_days !== undefined && data.domain_age_days !== null
                ? Number(data.domain_age_days) || null
                : null,
          },
        };
      } catch (err) {
        clearTimeout(timer);
        if (err instanceof ServiceUnavailableException) {
          throw err;
        }
        const isTimeout = err?.name === 'AbortError';
        lastError = err;
        if (attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, 400 * attempt));
          continue;
        }
        this.logger.warn(
          `ZeroBounce verification failed (${isTimeout ? 'timeout' : 'unavailable'}).`,
        );
        throw new ServiceUnavailableException({
          code: isTimeout ? 'PROVIDER_TIMEOUT' : 'PROVIDER_UNAVAILABLE',
          message: isTimeout
            ? 'Email verification provider timed out. Please retry.'
            : 'Unable to reach email verification provider. Please retry later.',
        });
      }
    }

    throw new ServiceUnavailableException({
      code: 'PROVIDER_UNAVAILABLE',
      message: 'Email verification provider is temporarily unavailable. Retry later.',
    });
  }
}
