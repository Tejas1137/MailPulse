import { Dependencies, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Worker } from 'bullmq';
import { getRedisConnectionOptions } from '../../config/redis.config';
import { QUEUE_NAMES } from '../../queues/queue.constants';
import { AutomationExecutionService } from './automation-execution.service';

@Injectable()
@Dependencies(AutomationExecutionService, ConfigService)
export class AutomationWorkerService {
  constructor(executionService, configService) {
    this.executionService = executionService;
    this.configService = configService;
    this.logger = new Logger(AutomationWorkerService.name);
    this.worker = null;
  }

  async onModuleInit() {
    const connection = getRedisConnectionOptions({ maxRetriesPerRequest: null });
    const concurrency = Number(this.configService.get('campaignSending.workerConcurrency')) || 2;

    try {
      this.worker = new Worker(
        QUEUE_NAMES.AUTOMATION_EXECUTION,
        async (job) => {
          const { organizationId, executionId, workflowId, nodeKey } = job.data || {};
          if (!organizationId || !executionId || !workflowId || !nodeKey) {
            return { skipped: true };
          }
          return this.executionService.processExecutionNode({
            organizationId,
            executionId,
            workflowId,
            nodeKey,
          });
        },
        {
          connection,
          concurrency,
          lockDuration: 60000,
          maxStalledCount: 2,
        },
      );

      this.worker.on('error', (err) => {
        this.logger.warn(`Automation worker error: ${err?.code || 'unknown'}`);
      });

      this.worker.on('failed', (job, err) => {
        this.logger.warn(
          `Automation job failed id=${job?.id || 'n/a'} reason=${err?.message?.slice(0, 80) || 'error'}`,
        );
      });

      this.logger.log(`BullMQ automation worker listening (concurrency=${concurrency})`);
    } catch (err) {
      this.logger.warn(`Could not start automation worker: ${err?.message || 'unknown'}`);
    }
  }

  async onModuleDestroy() {
    if (this.worker) {
      await this.worker.close().catch(() => null);
      this.worker = null;
    }
  }
}
