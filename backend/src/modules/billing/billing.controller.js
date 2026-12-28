import {
  Bind,
  Body,
  Controller,
  Dependencies,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { ZodValidationPipe } from '../../common/utils/zod-validation.pipe';
import {
  billingProfileUpdateSchema,
  cancelSubscriptionSchema,
  initDevSubscriptionSchema,
  invoiceListQuerySchema,
  planCodeParamSchema,
  requestPlanChangeSchema,
  usageHistoryQuerySchema,
  uuidParamSchema,
} from './billing.schemas';
import { BillingService } from './billing.service';
import { UsageMeteringService } from './usage-metering.service';

@ApiTags('Billing')
@ApiBearerAuth('bearer')
@Controller('billing')
@UseGuards(PermissionsGuard)
@Dependencies(BillingService, UsageMeteringService)
export class BillingController {
  constructor(billingService, usageMeteringService) {
    this.billing = billingService;
    this.usage = usageMeteringService;
  }

  @Get('plans')
  @RequirePermissions('organization.view')
  @HttpCode(HttpStatus.OK)
  listPlans() {
    return this.billing.listPlans();
  }

  @Get('plans/:code')
  @RequirePermissions('organization.view')
  @HttpCode(HttpStatus.OK)
  @Bind(Param('code', new ZodValidationPipe(planCodeParamSchema)))
  getPlan(code) {
    return this.billing.getPlanByCode(code);
  }

  @Get('subscription')
  @RequirePermissions('organization.view')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser())
  getSubscription(currentUser) {
    return this.billing.getCurrentSubscription(currentUser.organizationId);
  }

  @Get('profile')
  @RequirePermissions('organization.view')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser())
  getProfile(currentUser) {
    return this.billing.getBillingProfile(currentUser.organizationId);
  }

  @Patch('profile')
  @RequirePermissions('organization.manageBilling')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser(), Body(new ZodValidationPipe(billingProfileUpdateSchema)))
  updateProfile(currentUser, body) {
    return this.billing.updateBillingProfile(
      currentUser.organizationId,
      currentUser.userId || currentUser.id,
      body,
    );
  }

  @Post('subscription/dev-init')
  @RequirePermissions('organization.manageBilling')
  @HttpCode(HttpStatus.CREATED)
  @Bind(CurrentUser(), Body(new ZodValidationPipe(initDevSubscriptionSchema)))
  initDevSubscription(currentUser, body) {
    return this.billing.initDevSubscription(
      currentUser.organizationId,
      currentUser.userId || currentUser.id,
      body,
    );
  }

  @Post('subscription/upgrade')
  @RequirePermissions('organization.manageBilling')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser(), Body(new ZodValidationPipe(requestPlanChangeSchema)))
  requestUpgrade(currentUser, body) {
    return this.billing.requestPlanChange(
      currentUser.organizationId,
      currentUser.userId || currentUser.id,
      body,
    );
  }

  @Post('subscription/downgrade')
  @RequirePermissions('organization.manageBilling')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser(), Body(new ZodValidationPipe(requestPlanChangeSchema)))
  requestDowngrade(currentUser, body) {
    return this.billing.requestPlanChange(
      currentUser.organizationId,
      currentUser.userId || currentUser.id,
      body,
    );
  }

  @Post('subscription/cancel')
  @RequirePermissions('organization.manageBilling')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser(), Body(new ZodValidationPipe(cancelSubscriptionSchema)))
  cancelSubscription(currentUser, body) {
    return this.billing.cancelSubscription(
      currentUser.organizationId,
      currentUser.userId || currentUser.id,
      body,
    );
  }

  @Post('subscription/reactivate')
  @RequirePermissions('organization.manageBilling')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser())
  reactivateSubscription(currentUser) {
    return this.billing.reactivateSubscription(
      currentUser.organizationId,
      currentUser.userId || currentUser.id,
    );
  }

  @Get('usage')
  @RequirePermissions('organization.view')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser())
  getUsage(currentUser) {
    return this.billing.getUsageOverview(currentUser.organizationId);
  }

  @Get('usage/history')
  @RequirePermissions('organization.view')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser(), Query(new ZodValidationPipe(usageHistoryQuerySchema)))
  getUsageHistory(currentUser, query) {
    return this.usage.getUsageHistory(currentUser.organizationId, query);
  }

  @Get('invoices')
  @RequirePermissions('organization.view')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser(), Query(new ZodValidationPipe(invoiceListQuerySchema)))
  listInvoices(currentUser, query) {
    return this.billing.listInvoices(currentUser.organizationId, query);
  }

  @Get('invoices/:invoiceId')
  @RequirePermissions('organization.view')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser(), Param('invoiceId', new ZodValidationPipe(uuidParamSchema)))
  getInvoice(currentUser, invoiceId) {
    return this.billing.getInvoiceById(currentUser.organizationId, invoiceId);
  }
}
