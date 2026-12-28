import {
  BadRequestException,
  ConflictException,
  Dependencies,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../database/prisma.service';
import { RedisRateLimiterService } from '../../common/rate-limit/redis-rate-limiter.service';
import { hashRequesterIdentifier } from '../forms/forms-security.util';
import { HONEYPOT_FIELD_NAME } from '../forms/forms.constants';
import { escapeCsvCell } from '../imports/spreadsheet-parser.util';
import { recordOutboxWebhookEvent } from '../developer/webhook-outbox.util';
import { EntitlementService } from '../billing/entitlement.service';
import { USAGE_METRICS } from '../billing/billing.constants';
import { DEFAULT_PAGE_SETTINGS } from './landing-pages.constants';

const PAGE_SELECT = Object.freeze({
  id: true,
  organizationId: true,
  name: true,
  publicSlug: true,
  status: true,
  version: true,
  publishedVersion: true,
  sectionsConfig: true,
  pageSettings: true,
  seoTitle: true,
  seoDescription: true,
  socialTitle: true,
  socialImageUrl: true,
  canonicalUrl: true,
  publishedAt: true,
  unpublishedAt: true,
  archivedAt: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { analyticsEvents: true, versions: true } },
});

@Injectable()
@Dependencies(PrismaService, ConfigService, RedisRateLimiterService, EntitlementService)
export class LandingPagesService {
  constructor(prismaService, configService, redisRateLimiterService, entitlementService = null) {
    this.prisma = prismaService;
    this.configService = configService;
    this.rateLimiter = redisRateLimiterService;
    this.entitlements = entitlementService;
  }

  _withUrls(page) {
    if (!page) return page;
    const frontendUrl = String(this.configService.get('frontendUrl') || 'http://localhost:3000').replace(/\/+$/, '');
    return {
      ...page,
      hostedUrl: `${frontendUrl}/p/${encodeURIComponent(page.publicSlug)}`,
      versionCount: page._count?.versions ?? 0,
      eventCount: page._count?.analyticsEvents ?? 0,
      _count: undefined,
    };
  }

  async listPages(organizationId, query = {}) {
    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const where = { organizationId, deletedAt: null };
    if (query.status) where.status = query.status;
    if (query.search) {
      const term = query.search.trim();
      where.OR = [
        { name: { contains: term } },
        { publicSlug: { contains: term } },
      ];
    }

    const [rows, total] = await Promise.all([
      this.prisma.landingPage.findMany({
        where,
        select: PAGE_SELECT,
        orderBy: [{ updatedAt: 'desc' }],
        skip,
        take: limit,
      }),
      this.prisma.landingPage.count({ where }),
    ]);

    return {
      items: rows.map((r) => this._withUrls(r)),
      pagination: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async _verifyEmbeddedForms(organizationId, sections = []) {
    const slugs = Array.from(
      new Set(
        (Array.isArray(sections) ? sections : [])
          .filter((s) => s.type === 'SIGNUP_FORM' && s.content?.formSlug)
          .map((s) => s.content.formSlug),
      ),
    );
    if (slugs.length === 0) return;

    const found = await this.prisma.signupForm.findMany({
      where: { organizationId, deletedAt: null, publicSlug: { in: slugs } },
      select: { publicSlug: true },
    });
    const foundSet = new Set(found.map((f) => f.publicSlug));
    for (const slug of slugs) {
      if (!foundSet.has(slug)) {
        throw new BadRequestException(`Embedded form "${slug}" was not found in this organization.`);
      }
    }
  }

  async createPage(organizationId, userId, dto) {
    await this._verifyEmbeddedForms(organizationId, dto.sectionsConfig);

    try {
      const doCreate = async (tx) => {
        if (this.entitlements) {
          await this.entitlements.assertWithinLimit(organizationId, USAGE_METRICS.LANDING_PAGES, {
            increment: 1,
            db: tx,
          });
        }
        return tx.landingPage.create({
        data: {
          organizationId,
          createdByUserId: userId || null,
          updatedByUserId: userId || null,
          name: dto.name,
          publicSlug: dto.publicSlug,
          status: 'DRAFT',
          version: 1,
          sectionsConfig: dto.sectionsConfig || [],
          pageSettings: dto.pageSettings || DEFAULT_PAGE_SETTINGS,
          seoTitle: dto.seoTitle ?? dto.name,
          seoDescription: dto.seoDescription ?? null,
          socialTitle: dto.socialTitle ?? null,
          socialImageUrl: dto.socialImageUrl ?? null,
          canonicalUrl: dto.canonicalUrl ?? null,
        },
        select: PAGE_SELECT,
      });
      };
      const created = this.entitlements
        ? await this.entitlements.runWithOrgLock(organizationId, doCreate)
        : await doCreate(this.prisma);
      return this._withUrls(created);
    } catch (err) {
      if (err?.code === 'P2002') {
        throw new ConflictException('A landing page with this slug already exists.');
      }
      throw err;
    }
  }

  async getPageById(organizationId, pageId) {
    const page = await this.prisma.landingPage.findFirst({
      where: { id: pageId, organizationId, deletedAt: null },
      select: PAGE_SELECT,
    });
    if (!page) throw new NotFoundException('Landing page not found.');
    return this._withUrls(page);
  }

  async updatePage(organizationId, userId, pageId, dto) {
    const existing = await this.prisma.landingPage.findFirst({
      where: { id: pageId, organizationId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('Landing page not found.');
    if (existing.status === 'ARCHIVED') {
      throw new BadRequestException('Archived landing pages cannot be modified.');
    }
    if (dto.expectedVersion !== undefined && existing.version !== dto.expectedVersion) {
      throw new ConflictException('This landing page was modified by another session. Reload first.');
    }
    if (dto.sectionsConfig !== undefined) {
      await this._verifyEmbeddedForms(organizationId, dto.sectionsConfig);
    }

    try {
      const updated = await this.prisma.landingPage.update({
        where: { id: existing.id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.publicSlug !== undefined ? { publicSlug: dto.publicSlug } : {}),
          ...(dto.sectionsConfig !== undefined ? { sectionsConfig: dto.sectionsConfig } : {}),
          ...(dto.pageSettings !== undefined ? { pageSettings: dto.pageSettings } : {}),
          ...(dto.seoTitle !== undefined ? { seoTitle: dto.seoTitle } : {}),
          ...(dto.seoDescription !== undefined ? { seoDescription: dto.seoDescription } : {}),
          ...(dto.socialTitle !== undefined ? { socialTitle: dto.socialTitle } : {}),
          ...(dto.socialImageUrl !== undefined ? { socialImageUrl: dto.socialImageUrl } : {}),
          ...(dto.canonicalUrl !== undefined ? { canonicalUrl: dto.canonicalUrl } : {}),
          updatedByUserId: userId || null,
          version: { increment: 1 },
        },
        select: PAGE_SELECT,
      });
      return this._withUrls(updated);
    } catch (err) {
      if (err?.code === 'P2002') {
        throw new ConflictException('A landing page with this slug already exists.');
      }
      throw err;
    }
  }

  async duplicatePage(organizationId, userId, pageId) {
    const existing = await this.prisma.landingPage.findFirst({
      where: { id: pageId, organizationId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('Landing page not found.');
    const suffix = Date.now().toString(36).slice(-5);
    const created = await this.prisma.landingPage.create({
      data: {
        organizationId,
        createdByUserId: userId || null,
        updatedByUserId: userId || null,
        name: `${existing.name} (Copy)`.slice(0, 150),
        publicSlug: `${existing.publicSlug}-copy-${suffix}`.slice(0, 120),
        status: 'DRAFT',
        version: 1,
        sectionsConfig: existing.sectionsConfig,
        pageSettings: existing.pageSettings || DEFAULT_PAGE_SETTINGS,
        seoTitle: existing.seoTitle,
        seoDescription: existing.seoDescription,
        socialTitle: existing.socialTitle,
        socialImageUrl: existing.socialImageUrl,
        canonicalUrl: null,
      },
      select: PAGE_SELECT,
    });
    return this._withUrls(created);
  }

  async publishPage(organizationId, userId, pageId) {
    const existing = await this.prisma.landingPage.findFirst({
      where: { id: pageId, organizationId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('Landing page not found.');
    if (existing.status === 'ARCHIVED') {
      throw new BadRequestException('Archived pages cannot be published.');
    }
    const sections = Array.isArray(existing.sectionsConfig) ? existing.sectionsConfig : [];
    if (sections.length === 0) {
      throw new BadRequestException('Add at least one section before publishing.');
    }
    await this._verifyEmbeddedForms(organizationId, sections);

    const updated = await this.prisma.$transaction(async (tx) => {
      const nextVersionNum = (existing.publishedVersion || 0) + 1;
      await tx.landingPageVersion.create({
        data: {
          organizationId,
          landingPageId: existing.id,
          versionNumber: nextVersionNum,
          sectionsConfig: existing.sectionsConfig,
          pageSettings: existing.pageSettings || DEFAULT_PAGE_SETTINGS,
          seoTitle: existing.seoTitle,
          seoDescription: existing.seoDescription,
          socialTitle: existing.socialTitle,
          socialImageUrl: existing.socialImageUrl,
          canonicalUrl: existing.canonicalUrl,
          publishedById: userId || null,
        },
      });
      const savedPage = await tx.landingPage.update({
        where: { id: existing.id },
        data: {
          status: 'PUBLISHED',
          publishedVersion: nextVersionNum,
          publishedAt: new Date(),
          unpublishedAt: null,
          updatedByUserId: userId || null,
        },
        select: PAGE_SELECT,
      });

      await recordOutboxWebhookEvent(tx, {
        organizationId,
        eventType: 'landing_page.published',
        eventKey: `landing_page.published:${existing.id}:v${nextVersionNum}`,
        data: {
          landingPageId: existing.id,
          publicSlug: existing.publicSlug,
          publishedVersion: nextVersionNum,
        },
      });

      return savedPage;
    });

    return this._withUrls(updated);
  }

  async unpublishPage(organizationId, userId, pageId) {
    const existing = await this.prisma.landingPage.findFirst({
      where: { id: pageId, organizationId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('Landing page not found.');
    const updated = await this.prisma.landingPage.update({
      where: { id: existing.id },
      data: {
        status: 'UNPUBLISHED',
        unpublishedAt: new Date(),
        updatedByUserId: userId || null,
      },
      select: PAGE_SELECT,
    });
    return this._withUrls(updated);
  }

  async archivePage(organizationId, userId, pageId) {
    const existing = await this.prisma.landingPage.findFirst({
      where: { id: pageId, organizationId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('Landing page not found.');
    const updated = await this.prisma.landingPage.update({
      where: { id: existing.id },
      data: {
        status: 'ARCHIVED',
        archivedAt: new Date(),
        updatedByUserId: userId || null,
      },
      select: PAGE_SELECT,
    });
    return this._withUrls(updated);
  }

  // -------------------------------------------------------------------------
  // Public Endpoints (No Auth, Zero Internal IDs Exposed)
  // -------------------------------------------------------------------------

  async getPublicPageBySlug(slug) {
    const page = await this.prisma.landingPage.findFirst({
      where: { publicSlug: slug, status: 'PUBLISHED', deletedAt: null },
      select: {
        organizationId: true,
        publicSlug: true,
        sectionsConfig: true,
        pageSettings: true,
        seoTitle: true,
        seoDescription: true,
        socialTitle: true,
        socialImageUrl: true,
        canonicalUrl: true,
      },
    });
    if (!page) {
      throw new NotFoundException('Landing page not found or unpublished.');
    }

    const sections = Array.isArray(page.sectionsConfig) ? page.sectionsConfig : [];
    const formSlugs = Array.from(
      new Set(
        sections
          .filter((s) => s.type === 'SIGNUP_FORM' && s.content?.formSlug)
          .map((s) => s.content.formSlug),
      ),
    );

    const embeddedForms = {};
    if (formSlugs.length > 0) {
      const forms = await this.prisma.signupForm.findMany({
        where: {
          organizationId: page.organizationId,
          status: 'PUBLISHED',
          deletedAt: null,
          publicSlug: { in: formSlugs },
        },
        select: {
          publicSlug: true,
          heading: true,
          description: true,
          submitButtonLabel: true,
          fieldsConfig: true,
          consentConfig: true,
          styleConfig: true,
          doubleOptInEnabled: true,
        },
      });
      for (const f of forms) {
        embeddedForms[f.publicSlug] = { ...f, honeypotFieldName: HONEYPOT_FIELD_NAME };
      }
    }

    // Never expose organizationId or internal IDs!
    return {
      publicSlug: page.publicSlug,
      sectionsConfig: sections,
      pageSettings: page.pageSettings || DEFAULT_PAGE_SETTINGS,
      seoTitle: page.seoTitle,
      seoDescription: page.seoDescription,
      socialTitle: page.socialTitle,
      socialImageUrl: page.socialImageUrl,
      canonicalUrl: page.canonicalUrl,
      embeddedForms,
    };
  }

  async recordPublicView(slug, meta = {}) {
    const page = await this.prisma.landingPage.findFirst({
      where: { publicSlug: slug, status: 'PUBLISHED', deletedAt: null },
      select: { id: true, organizationId: true, sectionsConfig: true },
    });
    if (!page) {
      throw new NotFoundException('Landing page not found or unpublished.');
    }

    const visitorHash = hashRequesterIdentifier(meta.ip, meta.userAgent);
    const rate = await this.rateLimiter.checkLimit(`lpview:${page.id}:${visitorHash}`, {
      windowMs: 60000,
      maxRequests: 30,
    });
    if (!rate.allowed) {
      throw new HttpException(
        { code: 'RATE_LIMITED', message: 'Too many requests.' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const now = new Date();
    const eventDate = now.toISOString().slice(0, 10);
    const dedupeKey = `PAGE_VIEW:${page.id}:${visitorHash}:${eventDate}`;

    let recorded = false;
    try {
      await this.prisma.pageAnalyticsEvent.create({
        data: {
          organizationId: page.organizationId,
          landingPageId: page.id,
          eventType: 'PAGE_VIEW',
          visitorHash,
          eventDate,
          dedupeKey,
          occurredAt: now,
        },
      });
      recorded = true;
    } catch (err) {
      if (err?.code !== 'P2002') throw err;
    }

    // Record FORM_VIEW for any embedded published signup forms on this page
    const sections = Array.isArray(page.sectionsConfig) ? page.sectionsConfig : [];
    const formSlugs = Array.from(
      new Set(sections.filter((s) => s.type === 'SIGNUP_FORM' && s.content?.formSlug).map((s) => s.content.formSlug)),
    );
    if (formSlugs.length > 0 && recorded) {
      const forms = await this.prisma.signupForm.findMany({
        where: { organizationId: page.organizationId, publicSlug: { in: formSlugs }, deletedAt: null },
        select: { id: true },
      });
      for (const f of forms) {
        await this.prisma.pageAnalyticsEvent
          .create({
            data: {
              organizationId: page.organizationId,
              landingPageId: page.id,
              formId: f.id,
              eventType: 'FORM_VIEW',
              visitorHash,
              eventDate,
              dedupeKey: `FORM_VIEW:${page.id}:${f.id}:${visitorHash}:${eventDate}`,
              occurredAt: now,
            },
          })
          .catch(() => null);
      }
    }

    return { recorded, duplicate: !recorded };
  }

  // -------------------------------------------------------------------------
  // Analytics & Formula-Safe CSV Export
  // -------------------------------------------------------------------------

  async getPageAnalytics(organizationId, pageId, query = {}) {
    const page = await this.prisma.landingPage.findFirst({
      where: { id: pageId, organizationId, deletedAt: null },
      select: { id: true, name: true, publicSlug: true, sectionsConfig: true },
    });
    if (!page) throw new NotFoundException('Landing page not found.');

    const sections = Array.isArray(page.sectionsConfig) ? page.sectionsConfig : [];
    const formSlugs = Array.from(
      new Set(sections.filter((s) => s.type === 'SIGNUP_FORM' && s.content?.formSlug).map((s) => s.content.formSlug)),
    );
    const linkedForms = formSlugs.length > 0
      ? await this.prisma.signupForm.findMany({
          where: { organizationId, publicSlug: { in: formSlugs }, deletedAt: null },
          select: { id: true },
        })
      : [];
    const linkedFormIds = linkedForms.map((f) => f.id);

    const whereOr = [{ landingPageId: page.id }];
    if (linkedFormIds.length > 0) {
      whereOr.push({ formId: { in: linkedFormIds }, eventType: { in: ['FORM_SUBMISSION', 'OPT_IN_CONFIRMED'] } });
    }

    const where = {
      organizationId,
      OR: whereOr,
      ...(query.fromDate || query.toDate
        ? {
            eventDate: {
              ...(query.fromDate ? { gte: query.fromDate } : {}),
              ...(query.toDate ? { lte: query.toDate } : {}),
            },
          }
        : {}),
    };

    const events = await this.prisma.pageAnalyticsEvent.findMany({
      where,
      select: { eventType: true, visitorHash: true, eventDate: true },
    });

    const uniqueVisitors = new Set();
    let pageViews = 0;
    let formViews = 0;
    let formSubmissions = 0;
    let optInConfirmations = 0;
    const byDayMap = new Map();

    for (const ev of events) {
      if (!byDayMap.has(ev.eventDate)) {
        byDayMap.set(ev.eventDate, {
          date: ev.eventDate,
          pageViews: 0,
          formViews: 0,
          formSubmissions: 0,
          optInConfirmations: 0,
        });
      }
      const bucket = byDayMap.get(ev.eventDate);
      if (ev.eventType === 'PAGE_VIEW') {
        pageViews += 1;
        bucket.pageViews += 1;
        uniqueVisitors.add(ev.visitorHash);
      } else if (ev.eventType === 'FORM_VIEW') {
        formViews += 1;
        bucket.formViews += 1;
      } else if (ev.eventType === 'FORM_SUBMISSION') {
        formSubmissions += 1;
        bucket.formSubmissions += 1;
      } else if (ev.eventType === 'OPT_IN_CONFIRMED') {
        optInConfirmations += 1;
        bucket.optInConfirmations += 1;
      }
    }

    const conversionRate =
      pageViews > 0 ? Number(((formSubmissions / pageViews) * 100).toFixed(2)) : 0;
    const confirmedRate =
      formSubmissions > 0 ? Number(((optInConfirmations / formSubmissions) * 100).toFixed(2)) : 0;

    return {
      page: { id: page.id, name: page.name, publicSlug: page.publicSlug },
      totals: {
        pageViews,
        uniqueVisitors: uniqueVisitors.size,
        formViews,
        formSubmissions,
        optInConfirmations,
        conversionRate,
        confirmedOptInRate: confirmedRate,
      },
      trendsByDay: Array.from(byDayMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
    };
  }

  async exportPageAnalyticsCsv(organizationId, pageId, query = {}) {
    const analytics = await this.getPageAnalytics(organizationId, pageId, query);
    const headers = ['date', 'pageViews', 'formViews', 'formSubmissions', 'optInConfirmations'];
    const lines = [headers.join(',')];
    for (const row of analytics.trendsByDay) {
      lines.push(
        [
          escapeCsvCell(row.date),
          escapeCsvCell(row.pageViews),
          escapeCsvCell(row.formViews),
          escapeCsvCell(row.formSubmissions),
          escapeCsvCell(row.optInConfirmations),
        ].join(','),
      );
    }
    return {
      filename: `landing-page-analytics-${analytics.page.publicSlug}.csv`,
      csv: `\uFEFF${lines.join('\r\n')}`,
    };
  }
}
