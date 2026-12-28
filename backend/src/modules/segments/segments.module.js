import { Module } from '@nestjs/common';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { SegmentsController } from './segments.controller';
import { SegmentsService } from './segments.service';

@Module({
  controllers: [SegmentsController],
  providers: [SegmentsService, PermissionsGuard],
  exports: [SegmentsService],
})
export class SegmentsModule {}
