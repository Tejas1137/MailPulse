import { Dependencies, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../database/prisma.service';
import {
  decryptTrackingToken,
  encryptTrackingToken,
  generateLinkShortCode,
  injectOpenPixelHtml,
  isSafeHttpUrl,
  rewriteTrackableLinksHtml,
} from './tracking-token.util';

@Injectable()
@Dependencies(PrismaService, ConfigService)
export class TrackingService {
  constructor(prismaService, configService) {
    this.prisma = prismaService;
    this.configService = configService;
    this.logger = new Logger(TrackingService.name);
  }

  _getSecret() {
    return (
      this.configService.get('campaignSending.trackingTokenSecret') ||
      this.configService.get('campaignSending.unsubscribeTokenSecret') ||
      this.configService.get('security.tokenHashSecret') ||
      ''
    );
  }

  _getBaseUrl() {
    return (
      this.configService.get('campaignSending.trackingBaseUrl') ||
      'http://localhost:4000/api/v1/public/track'
    ).replace(/\/+$/, '');
  }

  async _getOrCreateTrackedLink(organizationId, campaignId, destinationUrl) {
    const existing = await this.prisma.campaignTrackedLink.findFirst({
      where: { organizationId, campaignId, destinationUrl },
      select: { shortCode: true },
    });
    if (existing) return existing.shortCode;

    const shortCode = generateLinkShortCode();
    const created = await this.prisma.campaignTrackedLink.create({
      data: {
        organizationId,
        campaignId,
        shortCode,
        destinationUrl,
      },
      select: { shortCode: true },
    });
    return created.shortCode;
  }

  async applyTrackingToHtml(html, { organizationId, campaignId, recipientId }) {
    const secret = this._getSecret();
    if (!secret || secret.length < 16 || !html) {
      return html || '';
    }
    const baseUrl = this._getBaseUrl();

    // 1. Rewrite eligible HTTP/HTTPS links (skips unsubscribe, mailto:, tel:, anchors).
    const linkedHtml = await rewriteTrackableLinksHtml(html, {
      createTrackingUrl: async (url) => {
        const shortCode = await this._getOrCreateTrackedLink(organizationId, campaignId, url);
        const token = encryptTrackingToken(
          { t: 'c', o: organizationId, c: campaignId, r: recipientId, l: shortCode },
          secret,
        );
        return `${baseUrl}/click/${encodeURIComponent(token)}`;
      },
    });

    // 2. Append privacy-aware open tracking pixel.
    const openToken = encryptTrackingToken(
      { t: 'o', o: organizationId, c: campaignId, r: recipientId },
      secret,
    );
    return injectOpenPixelHtml(linkedHtml, `${baseUrl}/open/${encodeURIComponent(openToken)}`);
  }

  /**
   * Records a privacy-aware tracked open (does NOT store full IP addresses).
   * Note: image blocking / privacy proxies can affect tracked open accuracy.
   */
  async recordOpen(token, { userAgent } = {}) {
    const secret = this._getSecret();
    if (!secret || secret.length < 16) return { recorded: false };

    const claims = decryptTrackingToken(token, secret);
    if (!claims || claims.t !== 'o' || !claims.o || !claims.c || !claims.r) {
      return { recorded: false, reason: 'INVALID_TOKEN' };
    }

    const recipient = await this.prisma.campaignRecipient.findFirst({
      where: {
        id: claims.r,
        campaignId: claims.c,
        organizationId: claims.o,
      },
      select: {
        id: true,
        contactId: true,
        emailSnapshot: true,
        firstOpenedAt: true,
      },
    });
    if (!recipient) return { recorded: false, reason: 'RECIPIENT_NOT_FOUND' };

    const now = new Date();
    const isFirstOpen = !recipient.firstOpenedAt;

    await this.prisma.$transaction([
      this.prisma.campaignRecipient.update({
        where: { id: recipient.id },
        data: {
          openCount: { increment: 1 },
          firstOpenedAt: isFirstOpen ? now : undefined,
          lastOpenedAt: now,
        },
      }),
      this.prisma.campaign.update({
        where: { id: claims.c },
        data: {
          trackedOpenCount: { increment: 1 },
          ...(isFirstOpen ? { uniqueOpenCount: { increment: 1 } } : {}),
        },
      }),
      this.prisma.campaignEvent.create({
        data: {
          organizationId: claims.o,
          campaignId: claims.c,
          campaignRecipientId: recipient.id,
          contactId: recipient.contactId,
          email: recipient.emailSnapshot,
          eventType: 'OPENED',
          metadata: {
            isFirstOpen,
            userAgentClass: String(userAgent || '').slice(0, 60) || null,
            privacyNote: 'tracked_open_not_confirmed_human',
          },
          occurredAt: now,
          receivedAt: now,
        },
      }),
    ]);

    return { recorded: true, isFirstOpen };
  }

  /**
   * Validates encrypted click token, resolves stored HTTP/HTTPS URL, records CLICKED,
   * and returns the safe destination URL (prevents open redirects).
   */
  async resolveAndRecordClick(token, { userAgent } = {}) {
    const secret = this._getSecret();
    if (!secret || secret.length < 16) return null;

    const claims = decryptTrackingToken(token, secret);
    if (!claims || claims.t !== 'c' || !claims.o || !claims.c || !claims.r || !claims.l) {
      return null;
    }

    const [link, recipient] = await Promise.all([
      this.prisma.campaignTrackedLink.findFirst({
        where: {
          shortCode: claims.l,
          campaignId: claims.c,
          organizationId: claims.o,
        },
        select: { id: true, destinationUrl: true },
      }),
      this.prisma.campaignRecipient.findFirst({
        where: {
          id: claims.r,
          campaignId: claims.c,
          organizationId: claims.o,
        },
        select: {
          id: true,
          contactId: true,
          emailSnapshot: true,
          firstClickedAt: true,
        },
      }),
    ]);

    if (!link || !recipient || !isSafeHttpUrl(link.destinationUrl)) {
      return null;
    }

    const now = new Date();
    const isFirstClick = !recipient.firstClickedAt;

    await this.prisma.$transaction([
      this.prisma.campaignTrackedLink.update({
        where: { id: link.id },
        data: { clickCount: { increment: 1 } },
      }),
      this.prisma.campaignRecipient.update({
        where: { id: recipient.id },
        data: {
          clickCount: { increment: 1 },
          firstClickedAt: isFirstClick ? now : undefined,
          lastClickedAt: now,
        },
      }),
      this.prisma.campaign.update({
        where: { id: claims.c },
        data: {
          trackedClickCount: { increment: 1 },
          ...(isFirstClick ? { uniqueClickCount: { increment: 1 } } : {}),
        },
      }),
      this.prisma.campaignEvent.create({
        data: {
          organizationId: claims.o,
          campaignId: claims.c,
          campaignRecipientId: recipient.id,
          contactId: recipient.contactId,
          email: recipient.emailSnapshot,
          eventType: 'CLICKED',
          metadata: {
            isFirstClick,
            shortCode: claims.l,
            destinationUrl: link.destinationUrl,
            userAgentClass: String(userAgent || '').slice(0, 60) || null,
            scannerNote: 'tracked_click_may_include_scanners',
          },
          occurredAt: now,
          receivedAt: now,
        },
      }),
    ]);

    return { destinationUrl: link.destinationUrl, isFirstClick };
  }
}
