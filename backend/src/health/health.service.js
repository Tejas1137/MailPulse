import { Dependencies, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { RedisService } from '../queues/redis.service';
import { QueueService } from '../queues/queue.service';

@Injectable()
@Dependencies(PrismaService, RedisService, QueueService)
export class HealthService {
  constructor(prismaService, redisService, queueService) {
    this.prismaService = prismaService;
    this.redisService = redisService;
    this.queueService = queueService;
  }

  getBackendHealth() {
    return {
      status: 'ok',
      service: 'email-marketing-saas-backend',
      environment: process.env.NODE_ENV || 'development',
      uptimeSeconds: Math.floor(process.uptime()),
      queuesRegistered: this.queueService.listQueues(),
      timestamp: new Date().toISOString(),
    };
  }

  async getDatabaseHealth() {
    try {
      const result = await this.prismaService.checkConnection();
      return {
        status: 'ok',
        service: 'mysql',
        latencyMs: result.latencyMs,
        timestamp: new Date().toISOString(),
      };
    } catch {
      throw new ServiceUnavailableException({
        message: 'MySQL database is unavailable. Verify database service and connection settings.',
        details: {
          status: 'error',
          service: 'mysql',
        },
      });
    }
  }

  async getRedisHealth() {
    try {
      const result = await this.redisService.checkConnection();
      return {
        status: 'ok',
        service: 'redis',
        latencyMs: result.latencyMs,
        queuesRegistered: this.queueService.listQueues(),
        timestamp: new Date().toISOString(),
      };
    } catch {
      throw new ServiceUnavailableException({
        message: 'Redis is unavailable. Verify Redis service and connection settings.',
        details: {
          status: 'error',
          service: 'redis',
        },
      });
    }
  }
}
