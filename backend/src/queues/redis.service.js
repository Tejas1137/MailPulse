import { Injectable, Logger } from '@nestjs/common';
import Redis from 'ioredis';
import { getRedisConnectionOptions } from '../config/redis.config';

@Injectable()
export class RedisService {
  constructor() {
    this.logger = new Logger(RedisService.name);
    this.client = new Redis(
      getRedisConnectionOptions({
        enableOfflineQueue: false,
        connectTimeout: 2000,
        commandTimeout: 2000,
      }),
    );

    this.client.on('error', (error) => {
      this.logger.warn(`Redis connection error: ${error.code || 'unavailable'}`);
    });
  }

  getClient() {
    return this.client;
  }

  async checkConnection() {
    const start = Date.now();
    const healthClient = new Redis(
      getRedisConnectionOptions({
        enableOfflineQueue: false,
        connectTimeout: 2000,
        commandTimeout: 2000,
        retryStrategy: () => null,
        maxRetriesPerRequest: 0,
      }),
    );

    healthClient.on('error', () => {
      // Errors are surfaced cleanly by the caller without leaking credentials.
    });

    try {
      await healthClient.connect();
      const pong = await healthClient.ping();
      if (pong !== 'PONG') {
        throw new Error('Unexpected Redis PING response');
      }
      return {
        status: 'ok',
        latencyMs: Date.now() - start,
      };
    } finally {
      healthClient.disconnect();
    }
  }

  async onModuleDestroy() {
    try {
      if (this.client.status !== 'end') {
        this.client.disconnect();
      }
    } catch {
      // Ignore disconnect errors during shutdown.
    }
  }
}
