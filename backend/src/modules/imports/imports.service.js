import {
  BadRequestException,
  ConflictException,
  Dependencies,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { QueueService } from '../../queues/queue.service';
import { QUEUE_NAMES } from '../../queues/queue.constants';
import { EmailVerifierService } from '../email-verifier/email-verifier.service';
import { EmailVerificationPolicyService } from '../email-verifier/email-verification-policy.service';
import {
  CONTACT_STANDARD_FIELDS,
  getRequiredPermissionForImportType,
  IMPORT_PREVIEW_ROW_COUNT,
  MAX_STORED_ERRORS_PER_JOB,
  STAGED_FILE_RETENTION_HOURS,
} from './imports.constants';
import {
  buildCsvFromErrors,
  buildSampleTemplateBuffer,
  parseSpreadsheetBuffer,
  suggestColumnMapping,
  validateImportFile,
} from './spreadsheet-parser.util';
import {
  processContactsImport,
  validateContactsImport,
} from './processors/contacts-import.processor';
import {
  processListMembersImport,
  validateListMembersImport,
} from './processors/list-members-import.processor';
import {
  processTagAssignmentsImport,
  validateTagAssignmentsImport,
} from './processors/tag-assignments-import.processor';
import {
  processCustomFieldsImport,
  validateCustomFieldsImport,
} from './processors/custom-fields-import.processor';

const IMPORT_JOB_PUBLIC_SELECT = Object.freeze({
  id: true,
  organizationId: true,
  createdByUserId: true,
  type: true,
  status: true,
  originalFilename: true,
  mimeType: true,
  fileSizeBytes: true,
  columnMapping: true,
  config: true,
  totalRows: true,
  processedRows: true,
  validRows: true,
  invalidRows: true,
  successfulRows: true,
  failedRows: true,
  skippedRows: true,
  createdCount: true,
  updatedCount: true,
  duplicateCount: true,
  verificationSummary: true,
  errorSummary: true,
  cancelRequested: true,
  startedAt: true,
  completedAt: true,
  createdAt: true,
  updatedAt: true,
});

function hasPermission(permissionsMatrix, permissionKey) {
  if (!permissionsMatrix || typeof permissionsMatrix !== 'object') return false;
  const parts = permissionKey.split('.');
  let cur = permissionsMatrix;
  for (const part of parts) {
    if (!cur || typeof cur !== 'object' || !(part in cur)) return false;
    cur = cur[part];
  }
  return cur === true;
}

function formatFormatFromMimeOrName(mimeType, filename) {
  if (
    String(filename || '').toLowerCase().endsWith('.xlsx') ||
    String(mimeType || '').includes('spreadsheetml')
  ) {
    return 'xlsx';
  }
  return 'csv';
}

export async function dispatchImportJobExecution(
  prisma,
  importJobId,
  organizationId,
  { emailVerifierService = null, verificationPolicy = null } = {},
) {
  const job = await prisma.importJob.findFirst({
    where: { id: importJobId, organizationId },
  });

  if (!job) {
    throw new NotFoundException('Import job not found.');
  }

  if (job.status === 'CANCELLED' || job.cancelRequested) {
    await prisma.importJob.update({
      where: { id: job.id },
      data: {
        status: 'CANCELLED',
        fileData: null,
        completedAt: job.completedAt || new Date(),
      },
    });
    return { status: 'CANCELLED' };
  }

  if (job.status === 'COMPLETED' || job.status === 'COMPLETED_WITH_ERRORS') {
    return { status: job.status, skippedAlreadyComplete: true };
  }

  if (!job.fileData || job.fileData.length === 0) {
    await prisma.importJob.update({
      where: { id: job.id },
      data: {
        status: 'FAILED',
        errorSummary: 'Staged import file is no longer available.',
        completedAt: new Date(),
      },
    });
    return { status: 'FAILED' };
  }

  await prisma.importJob.update({
    where: { id: job.id },
    data: {
      status: 'PROCESSING',
      startedAt: job.startedAt || new Date(),
      errorSummary: null,
    },
  });

  const buffer = Buffer.isBuffer(job.fileData) ? job.fileData : Buffer.from(job.fileData);
  const format = formatFormatFromMimeOrName(job.mimeType, job.originalFilename);

  const isCancelled = async () => {
    const check = await prisma.importJob.findUnique({
      where: { id: job.id },
      select: { cancelRequested: true, status: true },
    });
    return !check || check.cancelRequested || check.status === 'CANCELLED';
  };

  try {
    const parsed = await parseSpreadsheetBuffer(buffer, format);

    await prisma.importJob.update({
      where: { id: job.id },
      data: { totalRows: parsed.rows.length },
    });

    let outcome;
    switch (job.type) {
      case 'CONTACTS':
        outcome = await processContactsImport({
          prisma,
          job,
          rows: parsed.rows,
          isCancelled,
          verificationPolicy: verificationPolicy || undefined,
          emailVerifierService,
        });
        break;
      case 'LIST_MEMBERS':
        outcome = await processListMembersImport({
          prisma,
          job,
          rows: parsed.rows,
          isCancelled,
          verificationPolicy: verificationPolicy || undefined,
        });
        break;
      case 'TAG_ASSIGNMENTS':
        outcome = await processTagAssignmentsImport({
          prisma,
          job,
          rows: parsed.rows,
          isCancelled,
          verificationPolicy: verificationPolicy || undefined,
        });
        break;
      case 'CUSTOM_FIELDS':
        outcome = await processCustomFieldsImport({ prisma, job, rows: parsed.rows, isCancelled });
        break;
      default:
        throw new BadRequestException(`Unsupported import type: ${job.type}`);
    }

    const counters = outcome.counters;
    const finalStatus = outcome.cancelled
      ? 'CANCELLED'
      : counters.failedRows > 0
        ? 'COMPLETED_WITH_ERRORS'
        : 'COMPLETED';

    const errorSummary = outcome.cancelled
      ? 'Import was cancelled by user.'
      : counters.failedRows > 0
        ? `${counters.failedRows} row(s) failed validation or import. Download the error CSV for details.`
        : null;

    await prisma.importJob.update({
      where: { id: job.id },
      data: {
        ...counters,
        verificationSummary: outcome.verificationSummary || null,
        status: finalStatus,
        errorSummary,
        fileData: null, // Immediately purge staged binary from MySQL once finished
        completedAt: new Date(),
      },
    });

    return { status: finalStatus, counters };
  } catch (err) {
    await prisma.importJob.update({
      where: { id: job.id },
      data: {
        status: 'FAILED',
        errorSummary: String(err?.message || 'Import processing failed.').slice(0, 500),
        fileData: null,
        completedAt: new Date(),
      },
    });
    throw err;
  }
}

@Injectable()
@Dependencies(
  PrismaService,
  QueueService,
  EmailVerifierService,
  EmailVerificationPolicyService,
)
export class ImportsService {
  constructor(prismaService, queueService, emailVerifierService, verificationPolicyService) {
    this.prisma = prismaService;
    this.queueService = queueService;
    this.emailVerifier = emailVerifierService;
    this.verificationPolicy = verificationPolicyService;
    this.logger = new Logger(ImportsService.name);
  }

  _assertImportTypePermission(currentUser, importType) {
    const required = getRequiredPermissionForImportType(importType);
    if (!hasPermission(currentUser?.role?.permissions, required)) {
      throw new ForbiddenException(
        `You do not have permission (${required}) to import ${importType.toLowerCase().replace('_', ' ')}.`,
      );
    }
  }

  async _getTargetFieldsForType(organizationId, importType) {
    switch (importType) {
      case 'CONTACTS': {
        const customFields = await this.prisma.customFieldDefinition.findMany({
          where: { organizationId },
          select: { id: true, name: true, key: true, fieldType: true, isRequired: true, options: true },
          orderBy: [{ createdAt: 'asc' }],
        });
        return {
          standardFields: CONTACT_STANDARD_FIELDS,
          customFields,
          suggestedKeys: [
            ...CONTACT_STANDARD_FIELDS,
            ...customFields.map((f) => f.key),
          ],
        };
      }
      case 'LIST_MEMBERS':
        return {
          standardFields: ['email'],
          customFields: [],
          suggestedKeys: ['email'],
        };
      case 'TAG_ASSIGNMENTS':
        return {
          standardFields: ['email', 'tagName', 'tagColor'],
          customFields: [],
          suggestedKeys: ['email', 'tagName', 'tagColor'],
        };
      case 'CUSTOM_FIELDS':
        return {
          standardFields: ['name', 'key', 'fieldType', 'isRequired', 'options'],
          customFields: [],
          suggestedKeys: ['name', 'key', 'fieldType', 'isRequired', 'options'],
        };
      default:
        throw new BadRequestException('Unsupported import type.');
    }
  }

  async uploadImportFile(currentUser, file, importType) {
    this._assertImportTypePermission(currentUser, importType);

    if (!file || !file.buffer) {
      throw new BadRequestException('Upload a .csv or .xlsx file in the "file" field.');
    }

    const validated = validateImportFile({
      buffer: file.buffer,
      originalFilename: file.originalname,
      mimeType: file.mimetype,
    });

    // Parse immediately on upload to reject empty, corrupted, or oversized-row files early.
    const parsed = await parseSpreadsheetBuffer(file.buffer, validated.format);

    const created = await this.prisma.importJob.create({
      data: {
        organizationId: currentUser.organizationId,
        createdByUserId: currentUser.userId,
        type: importType,
        status: 'UPLOADED',
        originalFilename: validated.safeFilename,
        mimeType: validated.normalizedMime,
        fileSizeBytes: validated.sizeBytes,
        fileData: file.buffer,
        totalRows: parsed.rows.length,
      },
      select: IMPORT_JOB_PUBLIC_SELECT,
    });

    return created;
  }

  async previewImport(currentUser, importId) {
    const job = await this.prisma.importJob.findFirst({
      where: {
        id: importId,
        organizationId: currentUser.organizationId,
      },
    });

    if (!job) {
      throw new NotFoundException('Import job not found.');
    }

    this._assertImportTypePermission(currentUser, job.type);

    if (!job.fileData || job.fileData.length === 0) {
      throw new ConflictException('Import file is no longer available for preview.');
    }

    const format = formatFormatFromMimeOrName(job.mimeType, job.originalFilename);
    const buffer = Buffer.isBuffer(job.fileData) ? job.fileData : Buffer.from(job.fileData);
    const parsed = await parseSpreadsheetBuffer(buffer, format);
    const target = await this._getTargetFieldsForType(currentUser.organizationId, job.type);
    const suggestedMapping = suggestColumnMapping(parsed.headers, target.standardFields);

    if (job.type === 'CONTACTS') {
      for (const cf of target.customFields) {
        const match = parsed.headers.find(
          (h) => h.toLowerCase().replace(/[^a-z0-9_]/g, '') === cf.key.toLowerCase(),
        );
        suggestedMapping[`cf:${cf.key}`] = match || null;
      }
    }

    return {
      importId: job.id,
      type: job.type,
      originalFilename: job.originalFilename,
      totalRows: parsed.rows.length,
      headers: parsed.headers,
      previewRows: parsed.rows.slice(0, IMPORT_PREVIEW_ROW_COUNT).map((r) => ({
        rowNumber: r.rowNumber,
        ...r.values,
      })),
      suggestedMapping,
      customFields: target.customFields,
    };
  }

  async validateImport(currentUser, importId, dto) {
    const job = await this.prisma.importJob.findFirst({
      where: {
        id: importId,
        organizationId: currentUser.organizationId,
      },
    });

    if (!job) {
      throw new NotFoundException('Import job not found.');
    }

    this._assertImportTypePermission(currentUser, job.type);

    if (job.status !== 'UPLOADED') {
      throw new ConflictException('Only uploaded imports can be validated before queuing.');
    }

    if (!job.fileData || job.fileData.length === 0) {
      throw new ConflictException('Staged import file is no longer available.');
    }

    const config = dto.config || {};
    if (
      job.type === 'CONTACTS' &&
      config.defaultConsentStatus === 'GRANTED' &&
      !config.defaultConsentSource
    ) {
      throw new BadRequestException(
        'defaultConsentSource is required when defaultConsentStatus is GRANTED.',
      );
    }

    const format = formatFormatFromMimeOrName(job.mimeType, job.originalFilename);
    const buffer = Buffer.isBuffer(job.fileData) ? job.fileData : Buffer.from(job.fileData);
    const parsed = await parseSpreadsheetBuffer(buffer, format);

    const verifierStatus = this.emailVerifier.getStatus();
    const attachProviderMeta = (summary) => {
      const vs = summary.verificationSummary || {};
      const requiresProviderVerificationCount =
        (vs.unverifiedCount || 0) + (vs.expiredCount || 0);
      return {
        ...summary,
        providerConfigured: Boolean(verifierStatus.configured),
        providerCode: verifierStatus.code,
        requiresProviderVerificationCount,
      };
    };

    switch (job.type) {
      case 'CONTACTS':
        return attachProviderMeta(
          await validateContactsImport(
            this.prisma,
            currentUser.organizationId,
            parsed.rows,
            dto.columnMapping,
            config,
            this.verificationPolicy,
          ),
        );
      case 'LIST_MEMBERS':
        return attachProviderMeta(
          await validateListMembersImport(
            this.prisma,
            currentUser.organizationId,
            parsed.rows,
            dto.columnMapping,
            config,
            this.verificationPolicy,
          ),
        );
      case 'TAG_ASSIGNMENTS':
        return attachProviderMeta(
          await validateTagAssignmentsImport(
            this.prisma,
            currentUser.organizationId,
            parsed.rows,
            dto.columnMapping,
            config,
            this.verificationPolicy,
          ),
        );
      case 'CUSTOM_FIELDS':
        return validateCustomFieldsImport(
          this.prisma,
          currentUser.organizationId,
          parsed.rows,
          dto.columnMapping,
        );
      default:
        throw new BadRequestException('Unsupported import type.');
    }
  }

  async confirmImport(currentUser, importId, dto) {
    const job = await this.prisma.importJob.findFirst({
      where: {
        id: importId,
        organizationId: currentUser.organizationId,
      },
      select: {
        id: true,
        organizationId: true,
        type: true,
        status: true,
        fileData: true,
      },
    });

    if (!job) {
      throw new NotFoundException('Import job not found.');
    }

    this._assertImportTypePermission(currentUser, job.type);

    if (job.status !== 'UPLOADED') {
      throw new ConflictException(`Import cannot be started from status "${job.status}".`);
    }

    const config = dto.config || {};
    if (
      job.type === 'CONTACTS' &&
      config.defaultConsentStatus === 'GRANTED' &&
      !config.defaultConsentSource
    ) {
      throw new BadRequestException(
        'defaultConsentSource is required when defaultConsentStatus is GRANTED.',
      );
    }

    // Validate target list/tag ownership immediately before queuing.
    if (job.type === 'LIST_MEMBERS') {
      if (!config.listId) {
        throw new BadRequestException('listId is required for LIST_MEMBERS imports.');
      }
      const list = await this.prisma.contactList.findFirst({
        where: { id: config.listId, organizationId: currentUser.organizationId, deletedAt: null },
        select: { id: true },
      });
      if (!list) {
        throw new NotFoundException('Target contact list not found.');
      }
    }

    if (job.type === 'TAG_ASSIGNMENTS' && !config.createTagsFromFile) {
      if (!config.tagId) {
        throw new BadRequestException('tagId is required unless createTagsFromFile is enabled.');
      }
      const tag = await this.prisma.tag.findFirst({
        where: { id: config.tagId, organizationId: currentUser.organizationId },
        select: { id: true },
      });
      if (!tag) {
        throw new NotFoundException('Target tag not found.');
      }
    }

    // Fail closed if provider is unconfigured and this import requires mailbox verification.
    if (job.type !== 'CUSTOM_FIELDS' && job.fileData && job.fileData.length > 0) {
      const verifierStatus = this.emailVerifier.getStatus();
      if (!verifierStatus.configured) {
        const format = formatFormatFromMimeOrName(job.mimeType, job.originalFilename);
        const buffer = Buffer.isBuffer(job.fileData) ? job.fileData : Buffer.from(job.fileData);
        const parsed = await parseSpreadsheetBuffer(buffer, format);
        let summary;
        if (job.type === 'CONTACTS') {
          summary = await validateContactsImport(
            this.prisma,
            currentUser.organizationId,
            parsed.rows,
            dto.columnMapping,
            config,
            this.verificationPolicy,
          );
        } else if (job.type === 'LIST_MEMBERS') {
          summary = await validateListMembersImport(
            this.prisma,
            currentUser.organizationId,
            parsed.rows,
            dto.columnMapping,
            config,
            this.verificationPolicy,
          );
        } else if (job.type === 'TAG_ASSIGNMENTS') {
          summary = await validateTagAssignmentsImport(
            this.prisma,
            currentUser.organizationId,
            parsed.rows,
            dto.columnMapping,
            config,
            this.verificationPolicy,
          );
        }
        const pendingCount =
          (summary?.verificationSummary?.unverifiedCount || 0) +
          (summary?.verificationSummary?.expiredCount || 0);
        if (pendingCount > 0) {
          throw new ServiceUnavailableException({
            code: 'PROVIDER_NOT_CONFIGURED',
            message: `${pendingCount} email(s) require verification, but no email verification provider is configured. Set EMAIL_VERIFIER_PROVIDER and EMAIL_VERIFIER_API_KEY in backend/.env.`,
          });
        }
      }
    }

    const updated = await this.prisma.importJob.update({
      where: { id: job.id },
      data: {
        status: 'QUEUED',
        columnMapping: dto.columnMapping,
        config,
        cancelRequested: false,
      },
      select: IMPORT_JOB_PUBLIC_SELECT,
    });

    // Only job IDs are placed in BullMQ — never full file bytes!
    const bullJob = await this.queueService.enqueueJob(
      QUEUE_NAMES.CONTACT_IMPORT,
      `import:${job.type.toLowerCase()}`,
      {
        importJobId: job.id,
        organizationId: currentUser.organizationId,
      },
      {
        jobId: `import-${job.id}`,
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
      },
    );

    await this.prisma.importJob.update({
      where: { id: job.id },
      data: { bullJobId: String(bullJob?.id || `import-${job.id}`) },
    });

    return updated;
  }

  async listImports(organizationId, query = {}) {
    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const where = { organizationId };
    if (query.type) where.type = query.type;
    if (query.status) where.status = query.status;

    const [items, total] = await Promise.all([
      this.prisma.importJob.findMany({
        where,
        select: IMPORT_JOB_PUBLIC_SELECT,
        orderBy: [{ createdAt: 'desc' }],
        skip,
        take: limit,
      }),
      this.prisma.importJob.count({ where }),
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

  async getImportById(organizationId, importId) {
    const job = await this.prisma.importJob.findFirst({
      where: { id: importId, organizationId },
      select: IMPORT_JOB_PUBLIC_SELECT,
    });

    if (!job) {
      throw new NotFoundException('Import job not found.');
    }

    return job;
  }

  async getImportErrors(organizationId, importId, query = {}) {
    const job = await this.prisma.importJob.findFirst({
      where: { id: importId, organizationId },
      select: { id: true, originalFilename: true },
    });

    if (!job) {
      throw new NotFoundException('Import job not found.');
    }

    const errorWhere = { organizationId, importJobId: importId };
    if (query.errorCode) errorWhere.errorCode = query.errorCode;
    if (query.search) {
      errorWhere.OR = [
        { email: { contains: query.search.trim().toLowerCase() } },
        { message: { contains: query.search.trim() } },
      ];
    }

    if (query.format === 'csv') {
      const errors = await this.prisma.importError.findMany({
        where: errorWhere,
        orderBy: [{ rowNumber: 'asc' }],
        take: MAX_STORED_ERRORS_PER_JOB,
        select: {
          rowNumber: true,
          email: true,
          errorCode: true,
          message: true,
          rawData: true,
        },
      });
      return {
        isCsv: true,
        filename: `import-errors-${importId.slice(0, 8)}.csv`,
        csv: buildCsvFromErrors(errors),
      };
    }

    const page = query.page || 1;
    const limit = query.limit || 50;
    const skip = (page - 1) * limit;

    const [items, total] = await Promise.all([
      this.prisma.importError.findMany({
        where: errorWhere,
        orderBy: [{ rowNumber: 'asc' }],
        skip,
        take: limit,
        select: {
          id: true,
          rowNumber: true,
          email: true,
          errorCode: true,
          message: true,
          rawData: true,
          createdAt: true,
        },
      }),
      this.prisma.importError.count({
        where: errorWhere,
      }),
    ]);

    return {
      isCsv: false,
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async cancelImport(currentUser, importId) {
    const job = await this.prisma.importJob.findFirst({
      where: { id: importId, organizationId: currentUser.organizationId },
      select: { id: true, type: true, status: true },
    });

    if (!job) {
      throw new NotFoundException('Import job not found.');
    }

    this._assertImportTypePermission(currentUser, job.type);

    if (['COMPLETED', 'COMPLETED_WITH_ERRORS', 'FAILED', 'CANCELLED'].includes(job.status)) {
      throw new ConflictException(`Import is already finished with status "${job.status}".`);
    }

    const immediateCancel = job.status === 'UPLOADED' || job.status === 'QUEUED';
    return this.prisma.importJob.update({
      where: { id: job.id },
      data: immediateCancel
        ? {
            cancelRequested: true,
            status: 'CANCELLED',
            fileData: null,
            errorSummary: 'Import was cancelled by user.',
            completedAt: new Date(),
          }
        : {
            cancelRequested: true,
          },
      select: IMPORT_JOB_PUBLIC_SELECT,
    });
  }

  async getSampleTemplate(type, format = 'csv') {
    return buildSampleTemplateBuffer(type, format);
  }

  async cleanupAbandonedStagedFiles() {
    const cutoff = new Date(Date.now() - STAGED_FILE_RETENTION_HOURS * 60 * 60 * 1000);
    const res = await this.prisma.importJob.updateMany({
      where: {
        status: 'UPLOADED',
        createdAt: { lt: cutoff },
        fileData: { not: null },
      },
      data: {
        fileData: null,
        status: 'CANCELLED',
        errorSummary: 'Abandoned upload expired after retention period.',
        completedAt: new Date(),
      },
    });
    if (res.count > 0) {
      this.logger.log(`Cleaned up ${res.count} abandoned staged import file(s).`);
    }
    return res.count;
  }
}
