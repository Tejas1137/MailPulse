import { Dependencies, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer from 'nodemailer';

/**
 * Classifies SMTP errors safely without ever exposing passwords or raw auth tokens.
 * - AUTH:          credential rejected (535 / EAUTH) — never retry blindly
 * - PERMANENT:     5xx recipient/policy rejection — do not retry
 * - TEMPORARY:     4xx transient deferral / connection refused before DATA — safe to retry
 * - AMBIGUOUS:     socket timeout/reset mid-DATA — server MAY have accepted; NEVER retry blindly
 */
export function classifySmtpError(err) {
  const code = String(err?.code || '').toUpperCase();
  const responseCode = Number(err?.responseCode || 0);
  const command = String(err?.command || '').toUpperCase();

  if (code === 'EAUTH' || responseCode === 535 || responseCode === 534) {
    return {
      category: 'AUTH',
      code: 'SMTP_AUTH_FAILED',
      retryable: false,
      safeMessage: 'SMTP authentication failed. Verify SMTP credentials on the server.',
    };
  }

  if (responseCode >= 500 && responseCode < 600) {
    return {
      category: 'PERMANENT',
      code: `SMTP_${responseCode}`,
      retryable: false,
      safeMessage: `Recipient mail server permanently rejected the message (SMTP ${responseCode}).`,
    };
  }

  if (responseCode >= 400 && responseCode < 500) {
    return {
      category: 'TEMPORARY',
      code: `SMTP_${responseCode}`,
      retryable: true,
      safeMessage: `Temporary SMTP deferral (SMTP ${responseCode}). Will retry later.`,
    };
  }

  // Timeout or connection drop AFTER DATA command may have already accepted the message.
  if (
    (command === 'DATA' || command === 'BODY' || !command) &&
    (code === 'ETIMEDOUT' || code === 'ESOCKET' || code === 'ECONNRESET')
  ) {
    return {
      category: 'AMBIGUOUS',
      code: 'SMTP_AMBIGUOUS_NETWORK_ERROR',
      retryable: false,
      safeMessage:
        'Connection interrupted during SMTP submission; delivery state is ambiguous. Not retried automatically to avoid duplicate emails.',
    };
  }

  if (
    code === 'ECONNECTION' ||
    code === 'ECONNREFUSED' ||
    code === 'ENOTFOUND' ||
    code === 'EDNS'
  ) {
    return {
      category: 'TEMPORARY',
      code: 'SMTP_CONNECTION_FAILED',
      retryable: true,
      safeMessage: 'Unable to connect to the configured SMTP server.',
    };
  }

  return {
    category: 'TEMPORARY',
    code: 'SMTP_SEND_ERROR',
    retryable: false,
    safeMessage: 'SMTP submission failed due to an unexpected transport error.',
  };
}

@Injectable()
@Dependencies(ConfigService)
export class SmtpTransportService {
  constructor(configService) {
    this.configService = configService;
    this.logger = new Logger(SmtpTransportService.name);
    this._transporter = null;
    this._mockTransport = null;
  }

  /**
   * Allows automated tests to inject a mock SMTP transport so real bulk emails are never sent.
   */
  setTransportForTesting(mockTransport) {
    this._mockTransport = mockTransport || null;
  }

  getConfig() {
    return {
      enabled: Boolean(this.configService.get('smtp.enabled')),
      host: this.configService.get('smtp.host') || null,
      port: this.configService.get('smtp.port') || 587,
      secure: Boolean(this.configService.get('smtp.secure')),
      user: this.configService.get('smtp.user') || null,
      password: this.configService.get('smtp.password') || null,
      connectionTimeout: this.configService.get('smtp.connectionTimeout') || 10000,
      greetingTimeout: this.configService.get('smtp.greetingTimeout') || 10000,
      socketTimeout: this.configService.get('smtp.socketTimeout') || 30000,
      maxConnections: this.configService.get('smtp.maxConnections') || 5,
      maxMessages: this.configService.get('smtp.maxMessages') || 100,
      fromName: this.configService.get('smtp.fromName') || null,
      fromEmail: this.configService.get('smtp.fromEmail') || null,
      replyTo: this.configService.get('smtp.replyTo') || null,
    };
  }

  /**
   * Never exposes SMTP_USER or SMTP_PASSWORD.
   */
  getSafeConfigSummary() {
    if (this._mockTransport) {
      return {
        enabled: true,
        configured: true,
        mode: 'mock',
        host: 'mock-smtp',
        port: 0,
        secure: false,
        hasAuth: false,
      };
    }
    const cfg = this.getConfig();
    const configured = Boolean(cfg.host && cfg.port);
    return {
      enabled: cfg.enabled,
      configured,
      mode: 'smtp',
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      hasAuth: Boolean(cfg.user && cfg.password),
      maxConnections: cfg.maxConnections,
      maxMessages: cfg.maxMessages,
      defaultFromEmail: cfg.fromEmail,
    };
  }

  isSendingAllowed() {
    if (this._mockTransport) return true;
    const cfg = this.getConfig();
    return Boolean(cfg.enabled && cfg.host && cfg.port);
  }

  _getTransporter() {
    if (this._mockTransport) return this._mockTransport;
    if (this._transporter) return this._transporter;

    const cfg = this.getConfig();
    if (!cfg.host) {
      const err = new Error('SMTP host is not configured.');
      err.code = 'SMTP_NOT_CONFIGURED';
      throw err;
    }

    const transportOptions = {
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      pool: true,
      maxConnections: cfg.maxConnections,
      maxMessages: cfg.maxMessages,
      connectionTimeout: cfg.connectionTimeout,
      greetingTimeout: cfg.greetingTimeout,
      socketTimeout: cfg.socketTimeout,
      requireTLS: !cfg.secure && cfg.port === 587,
    };

    if (cfg.user && cfg.password) {
      transportOptions.auth = {
        user: cfg.user,
        pass: cfg.password,
      };
    }

    this._transporter = nodemailer.createTransport(transportOptions);
    return this._transporter;
  }

  async verifyConnectivity() {
    const summary = this.getSafeConfigSummary();
    if (this._mockTransport) {
      if (typeof this._mockTransport.verify === 'function') {
        try {
          await this._mockTransport.verify();
        } catch (err) {
          const classified = classifySmtpError(err);
          return { ...summary, connected: false, code: classified.code, message: classified.safeMessage };
        }
      }
      return { ...summary, connected: true, code: 'READY', message: 'Mock SMTP transport ready.' };
    }

    if (!summary.enabled) {
      return {
        ...summary,
        connected: false,
        code: 'SMTP_DISABLED',
        message: 'Campaign SMTP sending is disabled (SMTP_ENABLED=false).',
      };
    }

    if (!summary.configured) {
      return {
        ...summary,
        connected: false,
        code: 'SMTP_NOT_CONFIGURED',
        message: 'SMTP_HOST and SMTP_PORT must be configured in backend/.env.',
      };
    }

    try {
      const transporter = this._getTransporter();
      await transporter.verify();
      return {
        ...summary,
        connected: true,
        code: 'READY',
        message: 'SMTP server connection verified.',
      };
    } catch (err) {
      const classified = classifySmtpError(err);
      this.logger.warn(`SMTP connectivity check failed (${classified.code}).`);
      return {
        ...summary,
        connected: false,
        code: classified.code,
        message: classified.safeMessage,
      };
    }
  }

  async sendMessage({ from, to, replyTo, subject, html, text, headers = {} }) {
    if (!this.isSendingAllowed()) {
      const cfg = this.getConfig();
      const err = new Error(
        cfg.enabled
          ? 'SMTP host is not configured.'
          : 'Campaign SMTP sending is disabled (SMTP_ENABLED=false).',
      );
      err.code = cfg.enabled ? 'SMTP_NOT_CONFIGURED' : 'SMTP_DISABLED';
      throw err;
    }

    const transporter = this._getTransporter();
    const info = await transporter.sendMail({
      from,
      to,
      replyTo: replyTo || undefined,
      subject,
      html,
      text: text || undefined,
      headers,
    });

    // Note: SMTP acceptance does NOT prove inbox delivery.
    return {
      accepted: Array.isArray(info?.accepted) ? info.accepted.length > 0 : true,
      messageId: info?.messageId || null,
      response: typeof info?.response === 'string' ? info.response.slice(0, 160) : 'SMTP accepted',
    };
  }

  async onModuleDestroy() {
    if (this._transporter && typeof this._transporter.close === 'function') {
      try {
        this._transporter.close();
      } catch {}
      this._transporter = null;
    }
  }
}
