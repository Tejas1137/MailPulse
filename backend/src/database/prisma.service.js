import { Injectable, Logger } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient {
  constructor() {
    super({
      log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
    });
    this.logger = new Logger(PrismaService.name);
  }

  async onModuleInit() {
    if (!process.env.DATABASE_URL) {
      this.logger.warn('DATABASE_URL is not set; skipping initial Prisma connection.');
      return;
    }

    try {
      await this.$connect();
      this.logger.log('Connected to MySQL database via Prisma.');
    } catch (error) {
      this.logger.warn(
        'Database is not reachable during startup. Health checks will report status dynamically.',
      );
    }
  }

  async onModuleDestroy() {
    try {
      await this.$disconnect();
    } catch {
      // Ignore disconnect errors when database was never connected.
    }
  }

  async checkConnection() {
    const start = Date.now();
    await this.$queryRaw`SELECT 1`;
    return {
      status: 'ok',
      latencyMs: Date.now() - start,
    };
  }
}
