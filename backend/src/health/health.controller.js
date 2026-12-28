import { Controller, Dependencies, Get, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../common/decorators/public.decorator';
import { HealthService } from './health.service';

@ApiTags('Health')
@Public()
@SkipThrottle()
@Controller('health')
@Dependencies(HealthService)
export class HealthController {
  constructor(healthService) {
    this.healthService = healthService;
  }

  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Check backend API availability' })
  @ApiResponse({ status: 200, description: 'Backend API is running' })
  checkBackend() {
    return this.healthService.getBackendHealth();
  }

  @Get('database')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Check MySQL database connectivity via Prisma' })
  @ApiResponse({ status: 200, description: 'Database connection is healthy' })
  @ApiResponse({ status: 503, description: 'Database is unavailable' })
  checkDatabase() {
    return this.healthService.getDatabaseHealth();
  }

  @Get('redis')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Check Redis connectivity for BullMQ queues' })
  @ApiResponse({ status: 200, description: 'Redis connection is healthy' })
  @ApiResponse({ status: 503, description: 'Redis is unavailable' })
  checkRedis() {
    return this.healthService.getRedisHealth();
  }
}
