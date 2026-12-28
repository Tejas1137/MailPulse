import { Module } from '@nestjs/common';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { CampaignsModule } from '../campaigns/campaigns.module';
import { ContactsModule } from '../contacts/contacts.module';
import { FormsModule } from '../forms/forms.module';
import { LandingPagesModule } from '../landing-pages/landing-pages.module';
import { ReportsModule } from '../reports/reports.module';
import { TemplatesModule } from '../templates/templates.module';
import { ApiKeyGuard } from './api-key.guard';
import { DeveloperController } from './developer.controller';
import { DeveloperService } from './developer.service';
import { PublicApiController } from './public-api.controller';
import { WebhookEventsService } from './webhook-events.service';
import { WebhookWorkerService } from './webhook-worker.service';

@Module({
  imports: [
    ContactsModule,
    CampaignsModule,
    FormsModule,
    LandingPagesModule,
    ReportsModule,
    TemplatesModule,
  ],
  controllers: [DeveloperController, PublicApiController],
  providers: [
    DeveloperService,
    WebhookEventsService,
    WebhookWorkerService,
    ApiKeyGuard,
    PermissionsGuard,
  ],
  exports: [DeveloperService, WebhookEventsService],
})
export class DeveloperModule {}
