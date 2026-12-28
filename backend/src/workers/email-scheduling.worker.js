import { Worker } from 'bullmq';
import { getRedisConnectionOptions } from '../config/redis.config';
import { QUEUE_NAMES } from '../queues/queue.constants';

export function createEmailSchedulingWorker() {
  return new Worker(
    QUEUE_NAMES.EMAIL_SCHEDULING,
    async (job) => ({
      skipped: true,
      reason: 'Email scheduling processing will be implemented in a future step.',
      jobName: job.name,
    }),
    {
      connection: getRedisConnectionOptions({ maxRetriesPerRequest: null }),
      concurrency: 2,
    },
  );
}
