import { Global, Module } from '@nestjs/common';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { BillingController } from './billing.controller';
import { BillingService } from './billing.service';
import { UnconfiguredBillingProvider } from './billing-provider.interface';
import { EntitlementService } from './entitlement.service';
import { UsageMeteringService } from './usage-metering.service';

@Global()
@Module({
  controllers: [BillingController],
  providers: [
    BillingService,
    EntitlementService,
    UsageMeteringService,
    UnconfiguredBillingProvider,
    PermissionsGuard,
  ],
  exports: [
    BillingService,
    EntitlementService,
    UsageMeteringService,
    UnconfiguredBillingProvider,
  ],
})
export class BillingModule {}
