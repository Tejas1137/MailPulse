import { Module } from '@nestjs/common';
import { HealthModule } from '../../health/health.module';
import { CampaignsModule } from '../campaigns/campaigns.module';
import { SuperAdminAuthController } from './super-admin-auth.controller';
import { SuperAdminAuthGuard } from './super-admin-auth.guard';
import { SuperAdminAuthService } from './super-admin-auth.service';
import { SuperAdminController } from './super-admin.controller';
import { SuperAdminPermissionsGuard } from './super-admin-permissions.guard';
import { SuperAdminService } from './super-admin.service';

@Module({
  imports: [HealthModule, CampaignsModule],
  controllers: [SuperAdminAuthController, SuperAdminController],
  providers: [
    SuperAdminAuthService,
    SuperAdminAuthGuard,
    SuperAdminPermissionsGuard,
    SuperAdminService,
  ],
  exports: [SuperAdminAuthService, SuperAdminService],
})
export class SuperAdminModule {}
