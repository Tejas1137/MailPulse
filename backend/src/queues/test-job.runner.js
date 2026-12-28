import 'dotenv/config';
import { Queue, QueueEvents } from 'bullmq';
import { getRedisConnectionOptions } from '../config/redis.config';
import { DEFAULT_JOB_OPTIONS, JOB_NAMES, QUEUE_NAMES } from './queue.constants';
import { createTestJobWorker } from '../workers/test-job.worker';

async function runQueueTest() {
  const connection = getRedisConnectionOptions({
    connectTimeout: 3000,
    maxRetriesPerRequest: null,
  });

  const queue = new Queue(QUEUE_NAMES.EMAIL_CAMPAIGN, {
    connection,
    defaultJobOptions: DEFAULT_JOB_OPTIONS,
  });
  const queueEvents = new QueueEvents(QUEUE_NAMES.EMAIL_CAMPAIGN, { connection });
  const worker = createTestJobWorker();

  queue.on('error', (err) => console.error('Queue error:', err.code || err.message));
  queueEvents.on('error', (err) => console.error('QueueEvents error:', err.code || err.message));

  try {
    await queueEvents.waitUntilReady();
    const job = await queue.add(JOB_NAMES.FOUNDATION_TEST, {
      message: 'Step 1 BullMQ foundation test job (no email sent)',
      createdAt: new Date().toISOString(),
    });

    console.log(`Enqueued job id=${job.id} on queue=${QUEUE_NAMES.EMAIL_CAMPAIGN}`);
    const result = await job.waitUntilFinished(queueEvents, 10000);
    console.log('Job completed with result:', result);
  } finally {
    await worker.close().catch(() => null);
    await queueEvents.close().catch(() => null);
    await queue.close().catch(() => null);
  }
}

runQueueTest()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('BullMQ test failed:', error.message || error);
    process.exit(1);
  });
