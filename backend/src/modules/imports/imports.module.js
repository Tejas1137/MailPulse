import { Module } from '@nestjs/common';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { ImportWorkerService } from './import-worker.service';
import { ImportsController } from './imports.controller';
import { ImportsService } from './imports.service';

@Module({
  controllers: [ImportsController],
  providers: [ImportsService, ImportWorkerService, PermissionsGuard],
  exports: [ImportsService],
})
export class ImportsModule {}
