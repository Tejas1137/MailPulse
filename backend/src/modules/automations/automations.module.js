import { Module } from '@nestjs/common';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { CampaignsModule } from '../campaigns/campaigns.module';
import { SegmentsModule } from '../segments/segments.module';
import { AutomationExecutionService } from './automation-execution.service';
import { AutomationWorkerService } from './automation-worker.service';
import { AutomationsController } from './automations.controller';
import { AutomationsService } from './automations.service';

@Module({
  imports: [SegmentsModule, CampaignsModule],
  controllers: [AutomationsController],
  providers: [
    AutomationsService,
    AutomationExecutionService,
    AutomationWorkerService,
    PermissionsGuard,
  ],
  exports: [AutomationsService, AutomationExecutionService],
})
export class AutomationsModule {}
