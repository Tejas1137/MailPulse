import { Injectable, Logger } from '@nestjs/common';
import { Queue } from 'bullmq';
import { getRedisConnectionOptions } from '../config/redis.config';
import { DEFAULT_JOB_OPTIONS, QUEUE_NAMES } from './queue.constants';

@Injectable()
export class QueueService {
  constructor() {
    this.logger = new Logger(QueueService.name);
    this.queues = new Map();
    this.initializeQueues();
  }

  initializeQueues() {
    const connection = getRedisConnectionOptions({
      enableOfflineQueue: false,
    });

    for (const queueName of Object.values(QUEUE_NAMES)) {
      const queue = new Queue(queueName, {
        connection,
        defaultJobOptions: DEFAULT_JOB_OPTIONS,
      });

      queue.on('error', (error) => {
        this.logger.warn(`Queue [${queueName}] error: ${error.code || 'unavailable'}`);
      });

      this.queues.set(queueName, queue);
    }
  }

  getQueue(queueName) {
    const queue = this.queues.get(queueName);
    if (!queue) {
      throw new Error(`Queue "${queueName}" is not registered.`);
    }
    return queue;
  }

  listQueues() {
    return Array.from(this.queues.keys());
  }

  async enqueueJob(queueName, jobName, payload, options = {}) {
    const queue = this.getQueue(queueName);
    return queue.add(jobName, payload, {
      ...DEFAULT_JOB_OPTIONS,
      ...options,
    });
  }

  async onModuleDestroy() {
    const closeTasks = Array.from(this.queues.values()).map((queue) =>
      queue.close().catch(() => null),
    );
    await Promise.all(closeTasks);
  }
}
