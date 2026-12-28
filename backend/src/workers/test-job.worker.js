import { Worker } from 'bullmq';
import { getRedisConnectionOptions } from '../config/redis.config';
import { JOB_NAMES, QUEUE_NAMES } from '../queues/queue.constants';

export function createTestJobWorker() {
  const worker = new Worker(
    QUEUE_NAMES.EMAIL_CAMPAIGN,
    async (job) => {
      if (job.name === JOB_NAMES.FOUNDATION_TEST) {
        return {
          processed: true,
          queue: QUEUE_NAMES.EMAIL_CAMPAIGN,
          jobName: job.name,
          receivedAt: new Date().toISOString(),
          echo: job.data?.message || null,
        };
      }
      return {
        processed: false,
        reason: `No handler registered for job "${job.name}" in Step 1.`,
      };
    },
    {
      connection: getRedisConnectionOptions({
        maxRetriesPerRequest: null,
      }),
      concurrency: 1,
    },
  );

  worker.on('completed', (job) => {
    console.log(`[Worker] Completed job id=${job.id} (${job.name})`);
  });

  worker.on('failed', (job, err) => {
    console.error(`[Worker] Failed job id=${job?.id}: ${err.message}`);
  });

  worker.on('error', (err) => {
    console.error(`[Worker] Connection error: ${err.code || err.message}`);
  });

  return worker;
}
