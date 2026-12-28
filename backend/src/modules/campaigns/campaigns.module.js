import { Module } from '@nestjs/common';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { SegmentsModule } from '../segments/segments.module';
import { CampaignAnalyticsService } from './campaign-analytics.service';
import { CampaignEventsController } from './campaign-events.controller';
import { CampaignSendingService } from './campaign-sending.service';
import { CampaignWorkerService } from './campaign-worker.service';
import { CampaignsController } from './campaigns.controller';
import { CampaignsService } from './campaigns.service';
import { ExperimentsController } from './experiments.controller';
import { ExperimentsService } from './experiments.service';
import { SendingRateLimitService } from './sending-rate-limit.util';
import { SmtpTransportService } from './smtp-transport.service';
import { SuppressionService } from './suppression.service';
import { TrackingController } from './tracking.controller';
import { TrackingService } from './tracking.service';
import { UnsubscribeController } from './unsubscribe.controller';

@Module({
  imports: [SegmentsModule],
  controllers: [
    CampaignsController,
    ExperimentsController,
    UnsubscribeController,
    CampaignEventsController,
    TrackingController,
  ],
  providers: [
    CampaignsService,
    CampaignSendingService,
    CampaignAnalyticsService,
    ExperimentsService,
    CampaignWorkerService,
    SmtpTransportService,
    SuppressionService,
    SendingRateLimitService,
    TrackingService,
    PermissionsGuard,
  ],
  exports: [
    CampaignsService,
    CampaignSendingService,
    CampaignAnalyticsService,
    ExperimentsService,
    SmtpTransportService,
    SuppressionService,
    TrackingService,
  ],
})
export class CampaignsModule {}
