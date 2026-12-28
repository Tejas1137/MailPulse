import { Dependencies, Injectable, Logger } from '@nestjs/common';
import { Worker } from 'bullmq';
import { getRedisConnectionOptions } from '../../config/redis.config';
import { QUEUE_NAMES } from '../../queues/queue.constants';
import { WebhookEventsService } from './webhook-events.service';

const OUTBOX_SWEEP_INTERVAL_MS = 10000;

@Injectable()
@Dependencies(WebhookEventsService)
export class WebhookWorkerService {
  constructor(webhookEventsService) {
    this.webhookEvents = webhookEventsService;
    this.logger = new Logger(WebhookWorkerService.name);
    this.worker = null;
    this._sweepTimer = null;
    this._sweeping = false;
  }

  async _runOutboxSweep() {
    if (this._sweeping) return;
    this._sweeping = true;
    try {
      await this.webhookEvents.dispatchPendingOutboxEvents(50);
    } catch (err) {
      this.logger.warn(`Webhook outbox sweep warning: ${err?.code || 'error'}`);
    } finally {
      this._sweeping = false;
    }
  }

  async onModuleInit() {
    const connection = getRedisConnectionOptions({ maxRetriesPerRequest: null });
    try {
      this.worker = new Worker(
        QUEUE_NAMES.WEBHOOK_DELIVERY,
        async (job) => {
          const { deliveryRecordId } = job.data || {};
          if (!deliveryRecordId) return { skipped: true };
          return this.webhookEvents.processDelivery(deliveryRecordId);
        },
        {
          connection,
          concurrency: 4,
          lockDuration: 30000,
          maxStalledCount: 2,
        },
      );

      this.worker.on('error', (err) => {
        this.logger.warn(`Webhook worker error: ${err?.code || 'unknown'}`);
      });

      this.logger.log('BullMQ outbound webhook worker listening (concurrency=4)');

      // Recover any PENDING outbox events immediately on startup, then poll periodically.
      this._runOutboxSweep().catch(() => null);
      this._sweepTimer = setInterval(() => {
        this._runOutboxSweep().catch(() => null);
      }, OUTBOX_SWEEP_INTERVAL_MS);
      if (typeof this._sweepTimer.unref === 'function') {
        this._sweepTimer.unref();
      }
    } catch (err) {
      this.logger.warn(`Could not start webhook worker: ${err?.message || 'unknown'}`);
    }
  }

  async onModuleDestroy() {
    if (this._sweepTimer) {
      clearInterval(this._sweepTimer);
      this._sweepTimer = null;
    }
    if (this.worker) {
      await this.worker.close().catch(() => null);
      this.worker = null;
    }
  }
}
