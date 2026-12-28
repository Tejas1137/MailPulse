import { Injectable, Logger } from '@nestjs/common';

const RESEND_API_URL = 'https://api.resend.com/emails';
const DEFAULT_TIMEOUT_MS = 10000;
const EMAIL_PATTERN = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

function isValidEmailAddress(value) {
  return typeof value === 'string' && value.trim().length > 3 && EMAIL_PATTERN.test(value.trim());
}

function sanitizeHeaderName(value) {
  if (typeof value !== 'string') {
    return '';
  }
  return value.replace(/[\r\n"<>]/g, '').trim();
}

function formatFromHeader(fromEmail, fromName) {
  const cleanEmail = String(fromEmail || '').trim();
  const cleanName = sanitizeHeaderName(fromName);
  return cleanName ? `${cleanName} <${cleanEmail}>` : cleanEmail;
}

function mapHttpStatusToErrorCode(status) {
  if (status === 400 || status === 422) {
    return 'PROVIDER_BAD_REQUEST';
  }
  if (status === 401 || status === 403) {
    return 'PROVIDER_AUTH_ERROR';
  }
  if (status === 429) {
    return 'RATE_LIMITED';
  }
  if (status >= 500) {
    return 'PROVIDER_SERVER_ERROR';
  }
  return 'PROVIDER_HTTP_ERROR';
}

/**
 * Resend HTTP API adapter using the native Node.js fetch API.
 * Official endpoint: https://resend.com/docs/api-reference/emails/send-email
 *
 * Security notes:
 * - Never logs API keys, recipient URLs, raw tokens, or provider response bodies.
 * - Reports `accepted: true` (status: "accepted"), never confirmed delivery.
 * - Performs a single request with timeout (no unbounded automatic retries).
 */
@Injectable()
export class ResendProvider {
  constructor() {
    this.logger = new Logger(ResendProvider.name);
    this.providerName = 'resend';
  }

  async sendEmail(message, config = {}, fetchImpl = fetch) {
    const apiKey = typeof config.apiKey === 'string' ? config.apiKey.trim() : '';
    const fromEmail = typeof config.from === 'string' ? config.from.trim() : '';
    const fromName = config.fromName || '';
    const timeoutMs =
      Number.isInteger(config.timeoutMs) && config.timeoutMs > 0
        ? config.timeoutMs
        : DEFAULT_TIMEOUT_MS;

    if (!apiKey) {
      return {
        accepted: false,
        status: 'not_configured',
        provider: this.providerName,
        messageId: null,
        errorCode: 'PROVIDER_NOT_CONFIGURED',
      };
    }

    if (!isValidEmailAddress(fromEmail)) {
      return {
        accepted: false,
        status: 'failed',
        provider: this.providerName,
        messageId: null,
        errorCode: 'INVALID_SENDER',
      };
    }

    const toEmail = typeof message?.to === 'string' ? message.to.trim() : '';
    if (!isValidEmailAddress(toEmail)) {
      return {
        accepted: false,
        status: 'failed',
        provider: this.providerName,
        messageId: null,
        errorCode: 'INVALID_RECIPIENT',
      };
    }

    const subject = typeof message?.subject === 'string' ? message.subject.trim() : '';
    const html = typeof message?.html === 'string' ? message.html : '';
    const text = typeof message?.text === 'string' ? message.text : '';

    if (!subject || (!html && !text)) {
      return {
        accepted: false,
        status: 'failed',
        provider: this.providerName,
        messageId: null,
        errorCode: 'VALIDATION_ERROR',
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetchImpl(RESEND_API_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          from: formatFromHeader(fromEmail, fromName),
          to: [toEmail],
          subject,
          html: html || undefined,
          text: text || undefined,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorCode = mapHttpStatusToErrorCode(response.status);
        this.logger.warn(
          `Resend API rejected request (status=${response.status}, errorCode=${errorCode}).`,
        );
        return {
          accepted: false,
          status: 'failed',
          provider: this.providerName,
          messageId: null,
          errorCode,
        };
      }

      let data;
      try {
        data = await response.json();
      } catch {
        this.logger.warn('Resend API returned a non-JSON success response.');
        return {
          accepted: false,
          status: 'failed',
          provider: this.providerName,
          messageId: null,
          errorCode: 'INVALID_PROVIDER_RESPONSE',
        };
      }

      if (!data || typeof data.id !== 'string' || data.id.trim().length === 0) {
        this.logger.warn('Resend API response was missing a valid message id.');
        return {
          accepted: false,
          status: 'failed',
          provider: this.providerName,
          messageId: null,
          errorCode: 'INVALID_PROVIDER_RESPONSE',
        };
      }

      return {
        accepted: true,
        status: 'accepted',
        provider: this.providerName,
        messageId: data.id,
        errorCode: null,
      };
    } catch (error) {
      if (error?.name === 'AbortError') {
        this.logger.warn(`Resend API request timed out after ${timeoutMs}ms.`);
        return {
          accepted: false,
          status: 'failed',
          provider: this.providerName,
          messageId: null,
          errorCode: 'NETWORK_TIMEOUT',
        };
      }

      this.logger.warn('Resend API network request failed.');
      return {
        accepted: false,
        status: 'failed',
        provider: this.providerName,
        messageId: null,
        errorCode: 'NETWORK_ERROR',
      };
    } finally {
      clearTimeout(timer);
    }
  }
}
