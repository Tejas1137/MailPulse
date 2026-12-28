import { Worker } from 'bullmq';
import { getRedisConnectionOptions } from '../config/redis.config';
import { QUEUE_NAMES } from '../queues/queue.constants';

export function createEmailCampaignWorker() {
  return new Worker(
    QUEUE_NAMES.EMAIL_CAMPAIGN,
    async (job) => ({
      skipped: true,
      reason: 'Email campaign processing will be implemented in a future step.',
      jobName: job.name,
    }),
    {
      connection: getRedisConnectionOptions({ maxRetriesPerRequest: null }),
      concurrency: 5,
    },
  );
}
