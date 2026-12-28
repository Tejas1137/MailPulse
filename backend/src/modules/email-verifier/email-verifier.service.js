import { z } from 'zod';
import {
  BadRequestException,
  Dependencies,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../database/prisma.service';
import { QueueService } from '../../queues/queue.service';
import { QUEUE_NAMES } from '../../queues/queue.constants';
import { normalizeEmail } from '../contacts/contacts.schemas';
import { escapeCsvCell } from '../imports/spreadsheet-parser.util';
import {
  DEFAULT_FRESHNESS_DAYS,
  DEFAULT_VERIFICATION_BATCH_CHUNK,
} from './email-verifier.constants';
import { EmailVerificationPolicyService } from './email-verification-policy.service';
import { ZeroBounceProvider } from './providers/zerobounce.provider';
import { parseEmailsFromUploadedFile } from './email-file-parser.util';

const emailSyntaxCheck = z.string().email();

const VERIFICATION_PUBLIC_SELECT = Object.freeze({
  id: true,
  organizationId: true,
  batchId: true,
  email: true,
  normalizedEmail: true,
  provider: true,
  status: true,
  subStatus: true,
  providerStatus: true,
  providerSubStatus: true,
  verifiedAt: true,
  expiresAt: true,
  providerResponse: true,
  createdAt: true,
  updatedAt: true,
});

const BATCH_PUBLIC_SELECT = Object.freeze({
  id: true,
  organizationId: true,
  createdByUserId: true,
  filename: true,
  status: true,
  totalEmails: true,
  processedEmails: true,
  validCount: true,
  invalidCount: true,
  catchAllCount: true,
  unknownCount: true,
  spamtrapCount: true,
  abuseCount: true,
  doNotMailCount: true,
  disposableCount: true,
  roleBasedCount: true,
  errorCount: true,
  errorSummary: true,
  startedAt: true,
  completedAt: true,
  createdAt: true,
  updatedAt: true,
});

function buildCsvFromVerifications(rows = []) {
  const headers = [
    'email',
    'status',
    'subStatus',
    'provider',
    'providerStatus',
    'providerSubStatus',
    'verifiedAt',
    'expiresAt',
  ];
  const lines = [headers.join(',')];
  for (const r of rows) {
    lines.push(
      [
        escapeCsvCell(r.email),
        escapeCsvCell(r.status),
        escapeCsvCell(r.subStatus),
        escapeCsvCell(r.provider),
        escapeCsvCell(r.providerStatus || ''),
        escapeCsvCell(r.providerSubStatus || ''),
        escapeCsvCell(r.verifiedAt ? new Date(r.verifiedAt).toISOString() : ''),
        escapeCsvCell(r.expiresAt ? new Date(r.expiresAt).toISOString() : ''),
      ].join(','),
    );
  }
  return `\uFEFF${lines.join('\r\n')}`;
}

@Injectable()
@Dependencies(
  PrismaService,
  ConfigService,
  QueueService,
  EmailVerificationPolicyService,
  ZeroBounceProvider,
)
export class EmailVerifierService {
  constructor(
    prismaService,
    configService,
    queueService,
    policyService,
    zeroBounceProvider,
  ) {
    this.prisma = prismaService;
    this.configService = configService;
    this.queueService = queueService;
    this.policy = policyService;
    this.zeroBounceProvider = zeroBounceProvider;
    this.logger = new Logger(EmailVerifierService.name);
  }

  getProviderConfig() {
    return {
      provider: (this.configService.get('emailVerifier.provider') || 'none').toLowerCase(),
      apiKey: this.configService.get('emailVerifier.apiKey') || null,
      timeoutMs: this.configService.get('emailVerifier.timeoutMs') || 10000,
      freshnessDays:
        this.configService.get('emailVerifier.freshnessDays') || DEFAULT_FRESHNESS_DAYS,
    };
  }

  getActiveAdapter(config) {
    if (config.provider === 'zerobounce') {
      return this.zeroBounceProvider;
    }
    return null;
  }

  getStatus() {
    const cfg = this.getProviderConfig();
    const adapter = this.getActiveAdapter(cfg);
    const configured = Boolean(adapter && adapter.isConfigured(cfg));

    if (!configured) {
      return {
        configured: false,
        code: 'PROVIDER_NOT_CONFIGURED',
        provider: null,
        freshnessDays: cfg.freshnessDays,
        message:
          'No email verification provider is configured. Set EMAIL_VERIFIER_PROVIDER and EMAIL_VERIFIER_API_KEY in backend/.env to enable verification.',
      };
    }

    return {
      configured: true,
      code: 'READY',
      provider: adapter.getName(),
      freshnessDays: cfg.freshnessDays,
      message: null,
    };
  }

  _requireConfiguredAdapter() {
    const cfg = this.getProviderConfig();
    const adapter = this.getActiveAdapter(cfg);
    if (!adapter || !adapter.isConfigured(cfg)) {
      throw new ServiceUnavailableException({
        code: 'PROVIDER_NOT_CONFIGURED',
        message:
          'Email verification provider is not configured. Verification cannot be bypassed. Set EMAIL_VERIFIER_PROVIDER and EMAIL_VERIFIER_API_KEY in backend/.env.',
      });
    }
    return { cfg, adapter };
  }

  async _persistResult({ organizationId, batchId = null, email, result, freshnessDays }) {
    const normalizedEmail = normalizeEmail(email);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + freshnessDays * 24 * 60 * 60 * 1000);

    const saved = await this.prisma.emailVerification.upsert({
      where: {
        organizationId_normalizedEmail: {
          organizationId,
          normalizedEmail,
        },
      },
      update: {
        batchId: batchId ?? undefined,
        email: normalizedEmail,
        provider: result.provider,
        status: result.status,
        subStatus: result.subStatus || 'NONE',
        providerStatus: result.providerStatus || null,
        providerSubStatus: result.providerSubStatus || null,
        verifiedAt: now,
        expiresAt,
        providerResponse: result.sanitizedResponse || null,
      },
      create: {
        organizationId,
        batchId,
        email: normalizedEmail,
        normalizedEmail,
        provider: result.provider,
        status: result.status,
        subStatus: result.subStatus || 'NONE',
        providerStatus: result.providerStatus || null,
        providerSubStatus: result.providerSubStatus || null,
        verifiedAt: now,
        expiresAt,
        providerResponse: result.sanitizedResponse || null,
      },
      select: VERIFICATION_PUBLIC_SELECT,
    });

    // Keep cached verification snapshot on matching active org contacts in sync
    // (strictly separate from consentStatus — NEVER modifies consent!).
    await this.prisma.contact.updateMany({
      where: {
        organizationId,
        activeEmail: normalizedEmail,
        deletedAt: null,
      },
      data: {
        verificationStatus: saved.status,
        verificationSubStatus: saved.subStatus,
        verifiedAt: saved.verifiedAt,
      },
    });

    return saved;
  }

  async checkSingleEmail(organizationId, { email, forceRecheck = false }) {
    const normalizedEmail = normalizeEmail(email);
    if (!emailSyntaxCheck.safeParse(normalizedEmail).success) {
      throw new BadRequestException('Invalid email address format.');
    }

    if (!forceRecheck) {
      const existing = await this.prisma.emailVerification.findUnique({
        where: {
          organizationId_normalizedEmail: {
            organizationId,
            normalizedEmail,
          },
        },
        select: VERIFICATION_PUBLIC_SELECT,
      });

      if (existing && this.policy.isVerificationFresh(existing)) {
        const decision = this.policy.evaluateVerificationRecord(existing);
        return {
          ...existing,
          cached: true,
          policy: decision,
        };
      }
    }

    const { cfg, adapter } = this._requireConfiguredAdapter();
    const providerResult = await adapter.verifyEmail(normalizedEmail, cfg);
    const saved = await this._persistResult({
      organizationId,
      email: normalizedEmail,
      result: providerResult,
      freshnessDays: cfg.freshnessDays,
    });

    const decision = this.policy.evaluateVerificationRecord(saved);
    return {
      ...saved,
      cached: false,
      policy: decision,
    };
  }

  async createBatch(currentUser, { filename, emails }) {
    this._requireConfiguredAdapter();

    const uniqueNormalized = Array.from(
      new Set(
        emails
          .map((e) => normalizeEmail(e))
          .filter((e) => e.length > 0),
      ),
    );

    if (uniqueNormalized.length === 0) {
      throw new BadRequestException('No non-empty email addresses were provided.');
    }

    const batch = await this.prisma.emailVerificationBatch.create({
      data: {
        organizationId: currentUser.organizationId,
        createdByUserId: currentUser.userId,
        filename: filename || `batch-${new Date().toISOString().slice(0, 10)}.txt`,
        status: 'QUEUED',
        inputEmails: uniqueNormalized,
        totalEmails: uniqueNormalized.length,
      },
      select: BATCH_PUBLIC_SELECT,
    });

    // Only IDs are placed in BullMQ payload — never API keys or huge email lists.
    await this.queueService.enqueueJob(
      QUEUE_NAMES.EMAIL_VERIFICATION,
      'verify:batch',
      {
        batchId: batch.id,
        organizationId: currentUser.organizationId,
      },
      {
        jobId: `verify-batch-${batch.id}`,
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
      },
    );

    return batch;
  }

  async previewBatchFile(file, body = {}) {
    const parsed = await parseEmailsFromUploadedFile(file, body?.emailColumn);
    return {
      filename: parsed.filename,
      format: parsed.format,
      sizeBytes: parsed.sizeBytes,
      headers: parsed.headers,
      hasHeaderRow: parsed.hasHeaderRow,
      suggestedColumn: parsed.suggestedColumn,
      selectedColumn: parsed.selectedColumn,
      totalRows: parsed.totalRows,
      sampleRows: parsed.sampleRows,
      detectedEmailsCount: parsed.detectedEmailsCount,
      uniqueEmailsCount: parsed.uniqueEmailsCount,
      queuedEmailsCount: parsed.queuedEmailsCount,
      duplicateCount: parsed.duplicateCount,
      invalidSyntaxCount: parsed.invalidSyntaxCount,
      cappedAtMax: parsed.cappedAtMax,
      maxBatchEmails: parsed.maxBatchEmails,
    };
  }

  async createBatchFromFile(currentUser, file, body = {}) {
    this._requireConfiguredAdapter();
    const parsed = await parseEmailsFromUploadedFile(file, body?.emailColumn);
    if (parsed.emails.length === 0) {
      throw new BadRequestException(
        'No valid email addresses were found in the selected file/column.',
      );
    }

    const batchName =
      typeof body?.filename === 'string' && body.filename.trim()
        ? body.filename.trim().slice(0, 255)
        : parsed.filename;

    const batch = await this.createBatch(currentUser, {
      filename: batchName,
      emails: parsed.emails,
    });

    return {
      ...batch,
      extractionSummary: {
        filename: parsed.filename,
        format: parsed.format,
        selectedColumn: parsed.selectedColumn,
        totalRows: parsed.totalRows,
        detectedEmailsCount: parsed.detectedEmailsCount,
        uniqueQueuedCount: parsed.queuedEmailsCount,
        duplicatesRemoved: parsed.duplicateCount,
        invalidSyntaxSkipped: parsed.invalidSyntaxCount,
        cappedAtMax: parsed.cappedAtMax,
      },
    };
  }

  async processBatch(batchId, organizationId) {
    const batch = await this.prisma.emailVerificationBatch.findFirst({
      where: { id: batchId, organizationId },
    });

    if (!batch) {
      throw new NotFoundException('Verification batch not found.');
    }

    if (batch.status === 'COMPLETED' || batch.status === 'COMPLETED_WITH_ERRORS') {
      return { status: batch.status, skippedAlreadyComplete: true };
    }

    const inputEmails = Array.isArray(batch.inputEmails) ? batch.inputEmails : [];
    if (inputEmails.length === 0) {
      await this.prisma.emailVerificationBatch.update({
        where: { id: batch.id },
        data: {
          status: 'FAILED',
          errorSummary: 'No staged emails available for processing.',
          completedAt: new Date(),
        },
      });
      return { status: 'FAILED' };
    }

    const cfg = this.getProviderConfig();
    const adapter = this.getActiveAdapter(cfg);
    if (!adapter || !adapter.isConfigured(cfg)) {
      await this.prisma.emailVerificationBatch.update({
        where: { id: batch.id },
        data: {
          status: 'FAILED',
          errorSummary: 'Email verification provider is not configured (PROVIDER_NOT_CONFIGURED).',
          inputEmails: null,
          completedAt: new Date(),
        },
      });
      return { status: 'FAILED', code: 'PROVIDER_NOT_CONFIGURED' };
    }

    await this.prisma.emailVerificationBatch.update({
      where: { id: batch.id },
      data: { status: 'PROCESSING', startedAt: batch.startedAt || new Date(), errorSummary: null },
    });

    const counters = {
      processedEmails: 0,
      validCount: 0,
      invalidCount: 0,
      catchAllCount: 0,
      unknownCount: 0,
      spamtrapCount: 0,
      abuseCount: 0,
      doNotMailCount: 0,
      disposableCount: 0,
      roleBasedCount: 0,
      errorCount: 0,
    };

    const bump = (status, subStatus) => {
      if (status === 'VALID') counters.validCount += 1;
      else if (status === 'INVALID') counters.invalidCount += 1;
      else if (status === 'CATCH_ALL') counters.catchAllCount += 1;
      else if (status === 'SPAMTRAP') counters.spamtrapCount += 1;
      else if (status === 'ABUSE') counters.abuseCount += 1;
      else if (status === 'DO_NOT_MAIL') counters.doNotMailCount += 1;
      else counters.unknownCount += 1;

      if (subStatus === 'DISPOSABLE') counters.disposableCount += 1;
      if (subStatus === 'ROLE_BASED' || subStatus === 'ROLE_BASED_CATCH_ALL') {
        counters.roleBasedCount += 1;
      }
    };

    for (let i = 0; i < inputEmails.length; i += DEFAULT_VERIFICATION_BATCH_CHUNK) {
      const chunk = inputEmails.slice(i, i + DEFAULT_VERIFICATION_BATCH_CHUNK);
      for (const raw of chunk) {
        const email = normalizeEmail(raw);
        counters.processedEmails += 1;

        if (!emailSyntaxCheck.safeParse(email).success) {
          await this._persistResult({
            organizationId,
            batchId: batch.id,
            email,
            freshnessDays: cfg.freshnessDays,
            result: {
              provider: 'syntax_gate',
              status: 'INVALID',
              subStatus: 'FAILED_SYNTAX_CHECK',
              providerStatus: 'invalid',
              providerSubStatus: 'failed_syntax_check',
              sanitizedResponse: { reason: 'failed_syntax_check' },
            },
          });
          bump('INVALID', 'FAILED_SYNTAX_CHECK');
          continue;
        }

        // Reuse fresh verification inside same org instead of spending duplicate credits
        const existing = await this.prisma.emailVerification.findUnique({
          where: {
            organizationId_normalizedEmail: { organizationId, normalizedEmail: email },
          },
          select: VERIFICATION_PUBLIC_SELECT,
        });

        if (existing && this.policy.isVerificationFresh(existing)) {
          await this.prisma.emailVerification.update({
            where: { id: existing.id },
            data: { batchId: batch.id },
          });
          bump(existing.status, existing.subStatus);
          continue;
        }

        try {
          const result = await adapter.verifyEmail(email, cfg);
          await this._persistResult({
            organizationId,
            batchId: batch.id,
            email,
            result,
            freshnessDays: cfg.freshnessDays,
          });
          bump(result.status, result.subStatus);
        } catch {
          counters.errorCount += 1;
          counters.unknownCount += 1;
          await this._persistResult({
            organizationId,
            batchId: batch.id,
            email,
            freshnessDays: cfg.freshnessDays,
            result: {
              provider: adapter.getName(),
              status: 'UNKNOWN',
              subStatus: 'TIMEOUT_EXCEEDED',
              providerStatus: 'error',
              providerSubStatus: 'provider_error',
              sanitizedResponse: { reason: 'provider_error' },
            },
          });
        }
      }

      await this.prisma.emailVerificationBatch.update({
        where: { id: batch.id },
        data: { ...counters },
      });
    }

    const finalStatus =
      counters.errorCount > 0 ? 'COMPLETED_WITH_ERRORS' : 'COMPLETED';

    await this.prisma.emailVerificationBatch.update({
      where: { id: batch.id },
      data: {
        ...counters,
        status: finalStatus,
        inputEmails: null,
        errorSummary:
          counters.errorCount > 0
            ? `${counters.errorCount} address(es) encountered provider errors and were held as UNKNOWN.`
            : null,
        completedAt: new Date(),
      },
    });

    return { status: finalStatus, counters };
  }

  async listBatches(organizationId, query = {}) {
    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const where = { organizationId };
    if (query.status) where.status = query.status;

    const [items, total] = await Promise.all([
      this.prisma.emailVerificationBatch.findMany({
        where,
        select: BATCH_PUBLIC_SELECT,
        orderBy: [{ createdAt: 'desc' }],
        skip,
        take: limit,
      }),
      this.prisma.emailVerificationBatch.count({ where }),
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

  async getBatchById(organizationId, batchId) {
    const batch = await this.prisma.emailVerificationBatch.findFirst({
      where: { id: batchId, organizationId },
      select: BATCH_PUBLIC_SELECT,
    });
    if (!batch) {
      throw new NotFoundException('Verification batch not found.');
    }
    return batch;
  }

  async listResults(organizationId, query = {}, batchId = null) {
    const where = { organizationId };
    if (batchId) {
      const batch = await this.prisma.emailVerificationBatch.findFirst({
        where: { id: batchId, organizationId },
        select: { id: true },
      });
      if (!batch) {
        throw new NotFoundException('Verification batch not found.');
      }
      where.batchId = batchId;
    }
    if (query.status) where.status = query.status;
    if (query.search) {
      where.normalizedEmail = { contains: normalizeEmail(query.search) };
    }

    if (query.format === 'csv') {
      const rows = await this.prisma.emailVerification.findMany({
        where,
        select: VERIFICATION_PUBLIC_SELECT,
        orderBy: [{ verifiedAt: 'desc' }],
        take: 10000,
      });
      return {
        isCsv: true,
        filename: batchId
          ? `email-verification-batch-${batchId.slice(0, 8)}.csv`
          : 'email-verification-results.csv',
        csv: buildCsvFromVerifications(rows),
      };
    }

    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const [items, total] = await Promise.all([
      this.prisma.emailVerification.findMany({
        where,
        select: VERIFICATION_PUBLIC_SELECT,
        orderBy: [{ verifiedAt: 'desc' }],
        skip,
        take: limit,
      }),
      this.prisma.emailVerification.count({ where }),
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

  async getResultById(organizationId, verificationId) {
    const row = await this.prisma.emailVerification.findFirst({
      where: { id: verificationId, organizationId },
      select: VERIFICATION_PUBLIC_SELECT,
    });
    if (!row) {
      throw new NotFoundException('Verification record not found.');
    }
    return {
      ...row,
      policy: this.policy.evaluateVerificationRecord(row),
    };
  }

  async getSummaryStats(organizationId) {
    const grouped = await this.prisma.emailVerification.groupBy({
      by: ['status'],
      where: { organizationId },
      _count: { _all: true },
    });

    const subGrouped = await this.prisma.emailVerification.groupBy({
      by: ['subStatus'],
      where: {
        organizationId,
        subStatus: { in: ['DISPOSABLE', 'ROLE_BASED', 'ROLE_BASED_CATCH_ALL'] },
      },
      _count: { _all: true },
    });

    const counts = {
      totalChecked: 0,
      VALID: 0,
      INVALID: 0,
      CATCH_ALL: 0,
      UNKNOWN: 0,
      SPAMTRAP: 0,
      ABUSE: 0,
      DO_NOT_MAIL: 0,
      disposable: 0,
      roleBased: 0,
    };

    for (const g of grouped) {
      counts[g.status] = g._count._all;
      counts.totalChecked += g._count._all;
    }

    for (const sg of subGrouped) {
      if (sg.subStatus === 'DISPOSABLE') counts.disposable += sg._count._all;
      if (sg.subStatus === 'ROLE_BASED' || sg.subStatus === 'ROLE_BASED_CATCH_ALL') {
        counts.roleBased += sg._count._all;
      }
    }

    return counts;
  }
}
