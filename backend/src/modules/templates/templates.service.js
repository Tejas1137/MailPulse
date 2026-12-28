import { Dependencies, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { MjmlCompilerService } from './compiler/mjml-compiler.service';
import { EntitlementService } from '../billing/entitlement.service';
import { USAGE_METRICS } from '../billing/billing.constants';

const TEMPLATE_LIST_SELECT = Object.freeze({
  id: true,
  organizationId: true,
  name: true,
  subject: true,
  previewText: true,
  status: true,
  schemaVersion: true,
  thumbnailUrl: true,
  isStarter: true,
  createdByUserId: true,
  updatedByUserId: true,
  createdAt: true,
  updatedAt: true,
});

const TEMPLATE_DETAIL_SELECT = Object.freeze({
  ...TEMPLATE_LIST_SELECT,
  designJson: true,
  compiledHtml: true,
  plainText: true,
});

@Injectable()
@Dependencies(PrismaService, MjmlCompilerService, EntitlementService)
export class TemplatesService {
  constructor(prismaService, mjmlCompilerService, entitlementService = null) {
    this.prisma = prismaService;
    this.compiler = mjmlCompilerService;
    this.entitlements = entitlementService;
  }

  async listTemplates(organizationId, query = {}) {
    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const where = {
      organizationId,
      deletedAt: null,
    };

    if (query.status) {
      where.status = query.status;
    }

    if (typeof query.isStarter === 'boolean') {
      where.isStarter = query.isStarter;
    }

    if (query.search) {
      where.OR = [
        { name: { contains: query.search } },
        { subject: { contains: query.search } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.emailTemplate.findMany({
        where,
        select: TEMPLATE_LIST_SELECT,
        orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
        skip,
        take: limit,
      }),
      this.prisma.emailTemplate.count({ where }),
    ]);

    return {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async createTemplate(authContext, dto) {
    const compiled = this.compiler.compileDesign(dto.designJson, {
      subject: dto.subject ?? null,
      previewText: dto.previewText ?? null,
    });

    const doCreate = async (tx) => {
      if (this.entitlements) {
        await this.entitlements.assertWithinLimit(
          authContext.organizationId,
          USAGE_METRICS.EMAIL_TEMPLATES,
          { increment: 1, db: tx },
        );
      }
      return tx.emailTemplate.create({
        data: {
          organizationId: authContext.organizationId,
          createdByUserId: authContext.userId,
          updatedByUserId: authContext.userId,
          name: dto.name,
          subject: dto.subject ?? null,
          previewText: dto.previewText ?? null,
          status: dto.status || 'DRAFT',
          schemaVersion: compiled.schemaVersion,
          designJson: compiled.designJson,
          compiledHtml: compiled.compiledHtml,
          plainText: compiled.plainText,
          thumbnailUrl: dto.thumbnailUrl ?? null,
        },
        select: TEMPLATE_DETAIL_SELECT,
      });
    };

    return this.entitlements
      ? this.entitlements.runWithOrgLock(authContext.organizationId, doCreate)
      : doCreate(this.prisma);
  }

  async getTemplateById(organizationId, templateId) {
    const template = await this.prisma.emailTemplate.findFirst({
      where: {
        id: templateId,
        organizationId,
        deletedAt: null,
      },
      select: TEMPLATE_DETAIL_SELECT,
    });

    if (!template) {
      throw new NotFoundException('Email template not found.');
    }

    return template;
  }

  async updateTemplate(authContext, templateId, dto) {
    const existing = await this.getTemplateById(
      authContext.organizationId,
      templateId,
    );

    const data = {
      updatedByUserId: authContext.userId,
    };

    if (dto.name !== undefined) data.name = dto.name;
    if (dto.subject !== undefined) data.subject = dto.subject;
    if (dto.previewText !== undefined) data.previewText = dto.previewText;
    if (dto.status !== undefined) data.status = dto.status;
    if (dto.thumbnailUrl !== undefined) data.thumbnailUrl = dto.thumbnailUrl;

    const shouldRecompile =
      dto.designJson !== undefined ||
      dto.subject !== undefined ||
      dto.previewText !== undefined;

    if (shouldRecompile) {
      const nextDesign = dto.designJson !== undefined ? dto.designJson : existing.designJson;
      const nextSubject = dto.subject !== undefined ? dto.subject : existing.subject;
      const nextPreviewText =
        dto.previewText !== undefined ? dto.previewText : existing.previewText;

      const compiled = this.compiler.compileDesign(nextDesign, {
        subject: nextSubject,
        previewText: nextPreviewText,
      });

      data.schemaVersion = compiled.schemaVersion;
      data.designJson = compiled.designJson;
      data.compiledHtml = compiled.compiledHtml;
      data.plainText = compiled.plainText;
    }

    return this.prisma.emailTemplate.update({
      where: { id: existing.id },
      data,
      select: TEMPLATE_DETAIL_SELECT,
    });
  }

  async duplicateTemplate(authContext, templateId) {
    const existing = await this.getTemplateById(
      authContext.organizationId,
      templateId,
    );

    const compiled = this.compiler.compileDesign(existing.designJson, {
      subject: existing.subject,
      previewText: existing.previewText,
    });

    const suffix = ' (Copy)';
    const baseName = existing.name.slice(0, 150 - suffix.length);

    return this.prisma.emailTemplate.create({
      data: {
        organizationId: authContext.organizationId,
        createdByUserId: authContext.userId,
        updatedByUserId: authContext.userId,
        name: `${baseName}${suffix}`,
        subject: existing.subject,
        previewText: existing.previewText,
        status: 'DRAFT',
        schemaVersion: compiled.schemaVersion,
        designJson: compiled.designJson,
        compiledHtml: compiled.compiledHtml,
        plainText: compiled.plainText,
        thumbnailUrl: existing.thumbnailUrl,
        isStarter: false,
      },
      select: TEMPLATE_DETAIL_SELECT,
    });
  }

  async deleteTemplate(authContext, templateId) {
    const existing = await this.getTemplateById(
      authContext.organizationId,
      templateId,
    );

    await this.prisma.emailTemplate.update({
      where: { id: existing.id },
      data: {
        deletedAt: new Date(),
        updatedByUserId: authContext.userId,
      },
    });

    return {
      deleted: true,
      templateId: existing.id,
    };
  }

  async compileTemplate(organizationId, templateId, dto = {}) {
    const existing = await this.getTemplateById(organizationId, templateId);

    const targetDesign =
      dto.designJson !== undefined ? dto.designJson : existing.designJson;
    const targetSubject =
      dto.subject !== undefined ? dto.subject : existing.subject;
    const targetPreviewText =
      dto.previewText !== undefined ? dto.previewText : existing.previewText;

    const compiled = this.compiler.compileDesign(targetDesign, {
      subject: targetSubject,
      previewText: targetPreviewText,
    });

    return {
      templateId: existing.id,
      schemaVersion: compiled.schemaVersion,
      html: compiled.compiledHtml,
      plainText: compiled.plainText,
      warnings: compiled.warnings,
    };
  }
}
