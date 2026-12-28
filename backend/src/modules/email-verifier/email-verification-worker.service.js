import { Dependencies, Injectable, Logger } from '@nestjs/common';
import { Worker } from 'bullmq';
import { getRedisConnectionOptions } from '../../config/redis.config';
import { QUEUE_NAMES } from '../../queues/queue.constants';
import { EmailVerifierService } from './email-verifier.service';

@Injectable()
@Dependencies(EmailVerifierService)
export class EmailVerificationWorkerService {
  constructor(emailVerifierService) {
    this.verifier = emailVerifierService;
    this.logger = new Logger(EmailVerificationWorkerService.name);
    this.worker = null;
  }

  async onModuleInit() {
    try {
      this.worker = new Worker(
        QUEUE_NAMES.EMAIL_VERIFICATION,
        async (job) => {
          const { batchId, organizationId } = job.data || {};
          if (!batchId || !organizationId) {
            return { skipped: true, reason: 'Missing batchId or organizationId.' };
          }
          return this.verifier.processBatch(batchId, organizationId);
        },
        {
          connection: getRedisConnectionOptions({ maxRetriesPerRequest: null }),
          concurrency: 2,
        },
      );

      this.worker.on('error', (err) => {
        this.logger.warn(`Email verification worker error: ${err?.code || 'unknown'}`);
      });

      this.logger.log(
        `BullMQ email verification worker listening on [${QUEUE_NAMES.EMAIL_VERIFICATION}]`,
      );
    } catch (err) {
      this.logger.warn(
        `Could not start email verification worker: ${err?.message || 'unknown'}`,
      );
    }
  }

  async onModuleDestroy() {
    if (this.worker) {
      await this.worker.close().catch(() => null);
      this.worker = null;
    }
  }
}
