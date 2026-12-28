import { Module } from '@nestjs/common';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { RedisRateLimiterService } from '../../common/rate-limit/redis-rate-limiter.service';
import { CampaignsModule } from '../campaigns/campaigns.module';
import { DoubleOptInService } from './double-opt-in.service';
import { FormsController } from './forms.controller';
import { FormsService } from './forms.service';
import { PublicFormsController } from './public-forms.controller';
import { PublicOptInController } from './public-opt-in.controller';

@Module({
  imports: [CampaignsModule],
  controllers: [FormsController, PublicFormsController, PublicOptInController],
  providers: [
    FormsService,
    DoubleOptInService,
    RedisRateLimiterService,
    PermissionsGuard,
  ],
  exports: [FormsService, DoubleOptInService, RedisRateLimiterService],
})
export class FormsModule {}
