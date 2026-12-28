import { Dependencies, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ResendProvider } from './providers/resend.provider';
import {
  buildActionUrl,
  renderEmailVerificationTemplate,
  renderOrganizationInvitationTemplate,
  renderPasswordResetTemplate,
} from './templates/transactional-templates';

/**
 * Provider-independent transactional email service.
 *
 * Intentionally isolated from marketing campaign queues (`email-campaign-queue`)
 * and marketing unsubscribe behavior.
 *
 * IMPORTANT: Provider acceptance (`accepted: true`, status: "accepted") means
 * the provider accepted the API request — NOT confirmed inbox delivery.
 * Actual delivery confirmation requires future provider webhook events.
 * Raw verification, reset, and invitation tokens are NEVER logged.
 */
@Injectable()
@Dependencies(ConfigService, ResendProvider)
export class TransactionalEmailService {
  constructor(configService, resendProvider) {
    this.configService = configService;
    this.resendProvider = resendProvider;
    this.logger = new Logger(TransactionalEmailService.name);
  }

  getEmailConfig() {
    const provider = (
      this.configService.get('transactionalEmail.provider') || 'none'
    ).toLowerCase();
    const from = this.configService.get('transactionalEmail.from');
    const fromName =
      this.configService.get('transactionalEmail.fromName') || 'MailPulse SaaS';
    const resendApiKey = this.configService.get('transactionalEmail.resend.apiKey');
    const resendTimeoutMs =
      this.configService.get('transactionalEmail.resend.timeoutMs') || 10000;
    const isProduction = this.configService.get('env') === 'production';

    return {
      provider,
      from,
      fromName,
      resendApiKey,
      resendTimeoutMs,
      isProduction,
      urls: {
        emailVerification: this.configService.get(
          'transactionalEmail.urls.emailVerification',
        ),
        passwordReset: this.configService.get(
          'transactionalEmail.urls.passwordReset',
        ),
        invitationAccept: this.configService.get(
          'transactionalEmail.urls.invitationAccept',
        ),
      },
    };
  }

  isConfigured() {
    const cfg = this.getEmailConfig();
    if (cfg.provider === 'resend') {
      return Boolean(cfg.resendApiKey && cfg.from);
    }
    return false;
  }

  getStatus() {
    const cfg = this.getEmailConfig();
    if (cfg.provider === 'resend' && cfg.resendApiKey && cfg.from) {
      return {
        configured: true,
        provider: 'resend',
      };
    }

    return {
      configured: false,
      provider: cfg.provider === 'none' ? null : cfg.provider,
      reason: 'Transactional email provider credentials are not fully configured.',
    };
  }

  buildUnconfiguredResult(type, cfg) {
    this.logger.warn(
      `Transactional email skipped (${type}): provider not configured.`,
    );
    return {
      accepted: false,
      delivered: false,
      queued: false,
      status: 'not_configured',
      configured: false,
      provider: cfg.provider === 'none' ? null : cfg.provider,
      messageId: null,
      errorCode: 'PROVIDER_NOT_CONFIGURED',
      type,
    };
  }

  async dispatch(type, to, renderedMessage, cfg) {
    if (!this.isConfigured()) {
      return this.buildUnconfiguredResult(type, cfg);
    }

    if (cfg.provider !== 'resend') {
      return this.buildUnconfiguredResult(type, cfg);
    }

    const result = await this.resendProvider.sendEmail(
      {
        to,
        subject: renderedMessage.subject,
        html: renderedMessage.html,
        text: renderedMessage.text,
      },
      {
        apiKey: cfg.resendApiKey,
        from: cfg.from,
        fromName: cfg.fromName,
        timeoutMs: cfg.resendTimeoutMs,
      },
    );

    return {
      accepted: Boolean(result.accepted),
      delivered: false,
      queued: false,
      status: result.status,
      configured: true,
      provider: result.provider,
      messageId: result.messageId || null,
      errorCode: result.errorCode || null,
      type,
    };
  }

  async sendEmailVerification({ to, token, expiresAt }) {
    const type = 'EMAIL_VERIFICATION';
    const cfg = this.getEmailConfig();

    if (!this.isConfigured()) {
      return this.buildUnconfiguredResult(type, cfg);
    }

    const verificationUrl = buildActionUrl(
      cfg.urls.emailVerification,
      token,
      cfg.isProduction,
    );
    if (!verificationUrl) {
      this.logger.warn(
        'Transactional email skipped (EMAIL_VERIFICATION): EMAIL_VERIFICATION_URL is not configured or invalid.',
      );
      return {
        accepted: false,
        delivered: false,
        queued: false,
        status: 'failed',
        configured: true,
        provider: cfg.provider,
        messageId: null,
        errorCode: 'ACTION_URL_NOT_CONFIGURED',
        type,
      };
    }

    const rendered = renderEmailVerificationTemplate({
      brandName: cfg.fromName,
      verificationUrl,
      expiresAt,
    });

    return this.dispatch(type, to, rendered, cfg);
  }

  async sendPasswordReset({ to, token, expiresAt }) {
    const type = 'PASSWORD_RESET';
    const cfg = this.getEmailConfig();

    if (!this.isConfigured()) {
      return this.buildUnconfiguredResult(type, cfg);
    }

    const resetUrl = buildActionUrl(
      cfg.urls.passwordReset,
      token,
      cfg.isProduction,
    );
    if (!resetUrl) {
      this.logger.warn(
        'Transactional email skipped (PASSWORD_RESET): PASSWORD_RESET_URL is not configured or invalid.',
      );
      return {
        accepted: false,
        delivered: false,
        queued: false,
        status: 'failed',
        configured: true,
        provider: cfg.provider,
        messageId: null,
        errorCode: 'ACTION_URL_NOT_CONFIGURED',
        type,
      };
    }

    const rendered = renderPasswordResetTemplate({
      brandName: cfg.fromName,
      resetUrl,
      expiresAt,
    });

    return this.dispatch(type, to, rendered, cfg);
  }

  async sendOrganizationInvitation({
    to,
    organizationName,
    inviterName,
    roleName,
    token,
    expiresAt,
  }) {
    const type = 'ORGANIZATION_INVITATION';
    const cfg = this.getEmailConfig();

    if (!this.isConfigured()) {
      return this.buildUnconfiguredResult(type, cfg);
    }

    const acceptUrl = buildActionUrl(
      cfg.urls.invitationAccept,
      token,
      cfg.isProduction,
    );
    if (!acceptUrl) {
      this.logger.warn(
        'Transactional email skipped (ORGANIZATION_INVITATION): INVITATION_ACCEPT_URL is not configured or invalid.',
      );
      return {
        accepted: false,
        delivered: false,
        queued: false,
        status: 'failed',
        configured: true,
        provider: cfg.provider,
        messageId: null,
        errorCode: 'ACTION_URL_NOT_CONFIGURED',
        type,
      };
    }

    const rendered = renderOrganizationInvitationTemplate({
      brandName: cfg.fromName,
      organizationName,
      inviterName,
      roleName,
      acceptUrl,
      expiresAt,
    });

    return this.dispatch(type, to, rendered, cfg);
  }
}
