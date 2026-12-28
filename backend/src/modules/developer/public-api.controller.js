import {
  Bind,
  Body,
  Controller,
  Dependencies,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator';
import { ZodValidationPipe } from '../../common/utils/zod-validation.pipe';
import { PrismaService } from '../../database/prisma.service';
import { CampaignsService } from '../campaigns/campaigns.service';
import { ContactListsService } from '../contacts/contact-lists.service';
import {
  assignContactsToListSchema,
  assignTagsToContactSchema,
  createContactListSchema,
  createContactSchema,
  createTagSchema,
  listContactsQuerySchema,
  updateContactSchema,
  uuidParamSchema,
} from '../contacts/contacts.schemas';
import { ContactsService } from '../contacts/contacts.service';
import { TagsService } from '../contacts/tags.service';
import { createFormSchema, listFormsQuerySchema } from '../forms/forms.schemas';
import { FormsService } from '../forms/forms.service';
import { listLandingPagesQuerySchema } from '../landing-pages/landing-pages.schemas';
import { LandingPagesService } from '../landing-pages/landing-pages.service';
import { ReportsService } from '../reports/reports.service';
import { TemplatesService } from '../templates/templates.service';
import { ApiKeyGuard, RequireScopes } from './api-key.guard';

@ApiTags('Public Developer API')
@ApiSecurity('api-key')
@Controller('public-api')
@Public()
@UseGuards(ApiKeyGuard)
@Dependencies(
  PrismaService,
  ContactsService,
  ContactListsService,
  TagsService,
  CampaignsService,
  FormsService,
  LandingPagesService,
  ReportsService,
  TemplatesService,
)
export class PublicApiController {
  constructor(
    prismaService,
    contactsService,
    contactListsService,
    tagsService,
    campaignsService,
    formsService,
    landingPagesService,
    reportsService,
    templatesService,
  ) {
    this.prisma = prismaService;
    this.contacts = contactsService;
    this.lists = contactListsService;
    this.tags = tagsService;
    this.campaigns = campaignsService;
    this.forms = formsService;
    this.landingPages = landingPagesService;
    this.reports = reportsService;
    this.templates = templatesService;
  }

  async _withIdempotency(req, statusCode, fn) {
    const rawKey = req?.headers?.['idempotency-key'];
    const idempotencyKey =
      typeof rawKey === 'string' && rawKey.trim().length >= 4
        ? rawKey.trim().slice(0, 128)
        : null;
    const { organizationId, apiKeyId } = req.apiKeyContext;

    if (idempotencyKey) {
      const existing = await this.prisma.apiIdempotencyRecord.findUnique({
        where: {
          organizationId_apiKeyId_idempotencyKey: {
            organizationId,
            apiKeyId,
            idempotencyKey,
          },
        },
      });
      if (existing && new Date(existing.expiresAt) > new Date()) {
        return existing.responseBody;
      }
    }

    const result = await fn();

    if (idempotencyKey) {
      await this.prisma.apiIdempotencyRecord
        .upsert({
          where: {
            organizationId_apiKeyId_idempotencyKey: {
              organizationId,
              apiKeyId,
              idempotencyKey,
            },
          },
          update: {
            statusCode,
            responseBody: result,
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          },
          create: {
            organizationId,
            apiKeyId,
            idempotencyKey,
            method: String(req.method || 'POST').slice(0, 10),
            path: String(req.path || '').slice(0, 255),
            statusCode,
            responseBody: result,
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          },
        })
        .catch(() => null);
    }

    return result;
  }

  // Contacts (reuses ContactsService -> enforces consent & validation rules)
  @Get('contacts')
  @RequireScopes('contacts:read')
  @Bind(Req(), Query(new ZodValidationPipe(listContactsQuerySchema)))
  listContacts(req, query) {
    return this.contacts.listContacts(req.apiKeyContext.organizationId, query);
  }

  @Get('contacts/:id')
  @RequireScopes('contacts:read')
  @Bind(Req(), Param('id', new ZodValidationPipe(uuidParamSchema)))
  getContact(req, id) {
    return this.contacts.getContactById(req.apiKeyContext.organizationId, id);
  }

  @Post('contacts')
  @RequireScopes('contacts:write')
  @HttpCode(HttpStatus.CREATED)
  @Bind(Req(), Body(new ZodValidationPipe(createContactSchema)))
  createContact(req, body) {
    // Never allow API callers to spoof verificationStatus or consentSource
    return this._withIdempotency(req, 201, () =>
      this.contacts.createContact(req.apiKeyContext.organizationId, body),
    );
  }

  @Patch('contacts/:id')
  @RequireScopes('contacts:write')
  @Bind(
    Req(),
    Param('id', new ZodValidationPipe(uuidParamSchema)),
    Body(new ZodValidationPipe(updateContactSchema)),
  )
  updateContact(req, id, body) {
    return this.contacts.updateContact(req.apiKeyContext.organizationId, id, body);
  }

  // Contact Lists (reuses ContactListsService -> enforces MANDATORY email verification gate!)
  @Get('lists')
  @RequireScopes('lists:read')
  @Bind(Req(), Query())
  listContactLists(req, query) {
    return this.lists.listContactLists(req.apiKeyContext.organizationId, {
      page: Math.max(1, Number(query?.page || 1)),
      limit: Math.min(100, Math.max(1, Number(query?.limit || 20))),
    });
  }

  @Post('lists')
  @RequireScopes('lists:write')
  @HttpCode(HttpStatus.CREATED)
  @Bind(Req(), Body(new ZodValidationPipe(createContactListSchema)))
  createContactList(req, body) {
    return this._withIdempotency(req, 201, () =>
      this.lists.createContactList(req.apiKeyContext.organizationId, body),
    );
  }

  @Post('lists/:id/contacts')
  @RequireScopes('lists:write')
  @HttpCode(HttpStatus.OK)
  @Bind(
    Req(),
    Param('id', new ZodValidationPipe(uuidParamSchema)),
    Body(new ZodValidationPipe(assignContactsToListSchema)),
  )
  assignContactsToList(req, id, body) {
    return this.lists.assignContactsToList(req.apiKeyContext.organizationId, id, body);
  }

  // Tags
  @Get('tags')
  @RequireScopes('tags:read')
  @Bind(Req())
  listTags(req) {
    return this.tags.listTags(req.apiKeyContext.organizationId);
  }

  @Post('tags')
  @RequireScopes('tags:write')
  @HttpCode(HttpStatus.CREATED)
  @Bind(Req(), Body(new ZodValidationPipe(createTagSchema)))
  createTag(req, body) {
    return this._withIdempotency(req, 201, () =>
      this.tags.createTag(req.apiKeyContext.organizationId, body),
    );
  }

  @Post('contacts/:id/tags')
  @RequireScopes('tags:write')
  @HttpCode(HttpStatus.OK)
  @Bind(
    Req(),
    Param('id', new ZodValidationPipe(uuidParamSchema)),
    Body(new ZodValidationPipe(assignTagsToContactSchema)),
  )
  assignTagToContact(req, id, body) {
    return this.contacts.assignTagsToContact(req.apiKeyContext.organizationId, id, body);
  }

  // Campaigns (read-only)
  @Get('campaigns')
  @RequireScopes('campaigns:read')
  @Bind(Req(), Query())
  listCampaigns(req, query) {
    return this.campaigns.listCampaigns(req.apiKeyContext.organizationId, {
      page: Math.max(1, Number(query?.page || 1)),
      limit: Math.min(100, Math.max(1, Number(query?.limit || 20))),
    });
  }

  @Get('campaigns/:id')
  @RequireScopes('campaigns:read')
  @Bind(Req(), Param('id', new ZodValidationPipe(uuidParamSchema)))
  getCampaign(req, id) {
    return this.campaigns.getCampaignById(req.apiKeyContext.organizationId, id);
  }

  // Signup Forms
  @Get('forms')
  @RequireScopes('forms:read')
  @Bind(Req(), Query(new ZodValidationPipe(listFormsQuerySchema)))
  listForms(req, query) {
    return this.forms.listForms(req.apiKeyContext.organizationId, query);
  }

  @Post('forms')
  @RequireScopes('forms:write')
  @HttpCode(HttpStatus.CREATED)
  @Bind(Req(), Body(new ZodValidationPipe(createFormSchema)))
  createForm(req, body) {
    return this._withIdempotency(req, 201, () =>
      this.forms.createForm(req.apiKeyContext.organizationId, null, body),
    );
  }

  // Landing Pages (read-only)
  @Get('landing-pages')
  @RequireScopes('landing_pages:read')
  @Bind(Req(), Query(new ZodValidationPipe(listLandingPagesQuerySchema)))
  listLandingPages(req, query) {
    return this.landingPages.listPages(req.apiKeyContext.organizationId, query);
  }

  @Get('landing-pages/:id')
  @RequireScopes('landing_pages:read')
  @Bind(Req(), Param('id', new ZodValidationPipe(uuidParamSchema)))
  getLandingPage(req, id) {
    return this.landingPages.getPageById(req.apiKeyContext.organizationId, id);
  }

  // Reports (read-only)
  @Get('reports/overview')
  @RequireScopes('reports:read')
  @Bind(Req())
  getReportsOverview(req) {
    return this.reports.getOverview(req.apiKeyContext.organizationId);
  }

  // Templates (read-only SAFE METADATA ONLY — never exposes compiledHtml, designJson, plainText, or assets)
  @Get('templates')
  @RequireScopes('templates:read')
  @Bind(Req(), Query())
  listTemplates(req, query) {
    const page = Math.max(1, Number(query?.page || 1));
    const limit = Math.min(100, Math.max(1, Number(query?.limit || 20)));
    const search = typeof query?.search === 'string' ? query.search.trim().slice(0, 120) : undefined;
    const status =
      typeof query?.status === 'string' && ['DRAFT', 'PUBLISHED', 'ARCHIVED'].includes(query.status)
        ? query.status
        : undefined;
    return this.templates.listTemplates(req.apiKeyContext.organizationId, {
      page,
      limit,
      ...(search ? { search } : {}),
      ...(status ? { status } : {}),
    });
  }

  @Get('templates/:id')
  @RequireScopes('templates:read')
  @Bind(Req(), Param('id', new ZodValidationPipe(uuidParamSchema)))
  async getTemplate(req, id) {
    const tpl = await this.prisma.emailTemplate.findFirst({
      where: { id, organizationId: req.apiKeyContext.organizationId, deletedAt: null },
      select: {
        id: true,
        name: true,
        subject: true,
        previewText: true,
        status: true,
        schemaVersion: true,
        thumbnailUrl: true,
        isStarter: true,
        createdAt: true,
        updatedAt: true,
      },
    });
    if (!tpl) {
      throw new NotFoundException('Email template not found.');
    }
    return tpl;
  }
}
