import { Dependencies, Injectable, Logger } from '@nestjs/common';
import { Worker } from 'bullmq';
import { getRedisConnectionOptions } from '../../config/redis.config';
import { PrismaService } from '../../database/prisma.service';
import { QUEUE_NAMES } from '../../queues/queue.constants';
import { EmailVerifierService } from '../email-verifier/email-verifier.service';
import { EmailVerificationPolicyService } from '../email-verifier/email-verification-policy.service';
import { dispatchImportJobExecution, ImportsService } from './imports.service';

@Injectable()
@Dependencies(
  PrismaService,
  ImportsService,
  EmailVerifierService,
  EmailVerificationPolicyService,
)
export class ImportWorkerService {
  constructor(prismaService, importsService, emailVerifierService, verificationPolicyService) {
    this.prisma = prismaService;
    this.importsService = importsService;
    this.emailVerifier = emailVerifierService;
    this.verificationPolicy = verificationPolicyService;
    this.logger = new Logger(ImportWorkerService.name);
    this.worker = null;
  }

  async onModuleInit() {
    // Purge abandoned UPLOADED staged binaries on startup safely.
    this.importsService.cleanupAbandonedStagedFiles().catch((err) => {
      this.logger.warn(`Abandoned import cleanup skipped: ${err?.message || 'unknown'}`);
    });

    try {
      this.worker = new Worker(
        QUEUE_NAMES.CONTACT_IMPORT,
        async (job) => {
          const { importJobId, organizationId } = job.data || {};
          if (!importJobId || !organizationId) {
            return { skipped: true, reason: 'Missing importJobId or organizationId.' };
          }
          return dispatchImportJobExecution(this.prisma, importJobId, organizationId, {
            emailVerifierService: this.emailVerifier,
            verificationPolicy: this.verificationPolicy,
          });
        },
        {
          connection: getRedisConnectionOptions({ maxRetriesPerRequest: null }),
          concurrency: 2,
        },
      );

      this.worker.on('error', (err) => {
        this.logger.warn(`Import worker error: ${err?.code || err?.message || 'unknown'}`);
      });

      this.worker.on('failed', (job, err) => {
        this.logger.warn(
          `Import job failed (id=${job?.id || 'unknown'}): ${err?.message || 'error'}`,
        );
      });

      this.logger.log(`BullMQ import worker listening on [${QUEUE_NAMES.CONTACT_IMPORT}]`);
    } catch (err) {
      this.logger.warn(`Could not initialize BullMQ import worker: ${err?.message || 'unknown'}`);
    }
  }

  async onModuleDestroy() {
    if (this.worker) {
      await this.worker.close().catch(() => null);
      this.worker = null;
    }
  }
}
