import { PrismaClient } from '@prisma/client';
import { Worker } from 'bullmq';
import { getRedisConnectionOptions } from '../config/redis.config';
import { dispatchImportJobExecution } from '../modules/imports/imports.service';
import { QUEUE_NAMES } from '../queues/queue.constants';

export function createContactImportWorker(prismaClient) {
  const prisma = prismaClient || new PrismaClient();
  return new Worker(
    QUEUE_NAMES.CONTACT_IMPORT,
    async (job) => {
      const { importJobId, organizationId } = job.data || {};
      if (!importJobId || !organizationId) {
        return {
          skipped: true,
          reason: 'Missing importJobId or organizationId in job payload.',
          jobName: job.name,
        };
      }
      return dispatchImportJobExecution(prisma, importJobId, organizationId);
    },
    {
      connection: getRedisConnectionOptions({ maxRetriesPerRequest: null }),
      concurrency: 2,
    },
  );
}
