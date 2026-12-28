import { Dependencies, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Worker } from 'bullmq';
import { getRedisConnectionOptions } from '../../config/redis.config';
import { QUEUE_NAMES } from '../../queues/queue.constants';
import { CampaignSendingService } from './campaign-sending.service';

@Injectable()
@Dependencies(CampaignSendingService, ConfigService)
export class CampaignWorkerService {
  constructor(campaignSendingService, configService) {
    this.sending = campaignSendingService;
    this.configService = configService;
    this.logger = new Logger(CampaignWorkerService.name);
    this.workers = [];
  }

  async onModuleInit() {
    const concurrency = this.configService.get('campaignSending.workerConcurrency') || 2;
    const connection = getRedisConnectionOptions({ maxRetriesPerRequest: null });

    try {
      const dispatchWorker = new Worker(
        QUEUE_NAMES.CAMPAIGN_SEND,
        async (job) => {
          const { organizationId, campaignId } = job.data || {};
          if (!organizationId || !campaignId) return { skipped: true };
          return this.sending.processCampaignDispatch(organizationId, campaignId);
        },
        { connection, concurrency: 2 },
      );

      const recipientWorker = new Worker(
        QUEUE_NAMES.CAMPAIGN_RECIPIENT,
        async (job) => {
          const { organizationId, campaignId, campaignRecipientId } = job.data || {};
          if (!organizationId || !campaignId || !campaignRecipientId) return { skipped: true };
          return this.sending.processSingleRecipient(
            organizationId,
            campaignId,
            campaignRecipientId,
          );
        },
        {
          connection,
          concurrency,
          lockDuration: 60000,
          maxStalledCount: 2,
        },
      );

      const scheduleWorker = new Worker(
        QUEUE_NAMES.CAMPAIGN_SCHEDULE,
        async (job) => {
          const { organizationId, campaignId } = job.data || {};
          if (!organizationId || !campaignId) return { skipped: true };
          return this.sending.executeScheduledCampaign(organizationId, campaignId);
        },
        { connection, concurrency: 2 },
      );

      const eventsWorker = new Worker(
        QUEUE_NAMES.CAMPAIGN_EVENTS,
        async (job) => this.sending.ingestDeliveryEvent(job.data || {}),
        { connection, concurrency: 4 },
      );

      this.workers = [dispatchWorker, recipientWorker, scheduleWorker, eventsWorker];

      for (const w of this.workers) {
        w.on('error', (err) => {
          this.logger.warn(`Campaign worker error [${w.name}]: ${err?.code || 'unknown'}`);
        });
        w.on('failed', (job, err) => {
          this.logger.warn(
            `Campaign job failed [${w.name}] id=${job?.id || 'n/a'} reason=${err?.message?.slice(0, 80) || 'error'}`,
          );
        });
      }

      this.logger.log(
        `BullMQ campaign workers listening (concurrency=${concurrency})`,
      );
    } catch (err) {
      this.logger.warn(`Could not start campaign workers: ${err?.message || 'unknown'}`);
    }
  }

  async onModuleDestroy() {
    await Promise.all(this.workers.map((w) => w.close().catch(() => null)));
    this.workers = [];
  }
}
