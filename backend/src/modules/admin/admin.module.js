import { Module } from '@nestjs/common';
import { CampaignsModule } from '../campaigns/campaigns.module';
import { AdminController } from './admin.controller';

@Module({
  imports: [CampaignsModule],
  controllers: [AdminController],
})
export class AdminModule {}
