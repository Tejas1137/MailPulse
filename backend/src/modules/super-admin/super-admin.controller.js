import {
  Bind,
  Body,
  Controller,
  Dependencies,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator';
import { ZodValidationPipe } from '../../common/utils/zod-validation.pipe';
import {
  adminActionReasonSchema,
  dashboardQuerySchema,
  listAbuseQuerySchema,
  listAuditLogsQuerySchema,
  listCampaignsQuerySchema,
  listOrganizationsQuerySchema,
  listUsersQuerySchema,
  uuidParamSchema,
} from './super-admin.schemas';
import {
  CurrentPlatformAdmin,
  RequirePlatformPermissions,
} from './super-admin-auth.decorators';
import { SuperAdminAuthGuard } from './super-admin-auth.guard';
import { SuperAdminPermissionsGuard } from './super-admin-permissions.guard';
import { SuperAdminService } from './super-admin.service';

@ApiTags('Super Admin')
@Public() // Skips CUSTOMER JwtAuthGuard; protected strictly by platform guards below
@Controller('super-admin')
@UseGuards(SuperAdminAuthGuard, SuperAdminPermissionsGuard)
@Dependencies(SuperAdminService)
export class SuperAdminController {
  constructor(superAdminService) {
    this.superAdmin = superAdminService;
  }

  @Get('dashboard')
  @RequirePlatformPermissions('dashboard.view')
  @HttpCode(HttpStatus.OK)
  @Bind(Query(new ZodValidationPipe(dashboardQuerySchema)))
  getDashboard(query) {
    return this.superAdmin.getDashboardMetrics(query);
  }

  @Get('organizations')
  @RequirePlatformPermissions('organizations.view')
  @HttpCode(HttpStatus.OK)
  @Bind(Query(new ZodValidationPipe(listOrganizationsQuerySchema)))
  listOrganizations(query) {
    return this.superAdmin.listOrganizations(query);
  }

  @Get('organizations/:orgId')
  @RequirePlatformPermissions('organizations.view')
  @HttpCode(HttpStatus.OK)
  @Bind(Param('orgId', new ZodValidationPipe(uuidParamSchema)))
  getOrganization(orgId) {
    return this.superAdmin.getOrganizationDetail(orgId);
  }

  @Post('organizations/:orgId/suspend')
  @RequirePlatformPermissions('organizations.manage')
  @HttpCode(HttpStatus.OK)
  @Bind(
    CurrentPlatformAdmin(),
    Param('orgId', new ZodValidationPipe(uuidParamSchema)),
    Body(new ZodValidationPipe(adminActionReasonSchema)),
    Req(),
  )
  suspendOrganization(admin, orgId, body, req) {
    return this.superAdmin.setOrganizationStatus(admin, orgId, 'SUSPENDED', body.reason, req);
  }

  @Post('organizations/:orgId/reactivate')
  @RequirePlatformPermissions('organizations.manage')
  @HttpCode(HttpStatus.OK)
  @Bind(
    CurrentPlatformAdmin(),
    Param('orgId', new ZodValidationPipe(uuidParamSchema)),
    Body(new ZodValidationPipe(adminActionReasonSchema)),
    Req(),
  )
  reactivateOrganization(admin, orgId, body, req) {
    return this.superAdmin.setOrganizationStatus(admin, orgId, 'ACTIVE', body.reason, req);
  }

  @Post('organizations/:orgId/activate')
  @RequirePlatformPermissions('organizations.manage')
  @HttpCode(HttpStatus.OK)
  @Bind(
    CurrentPlatformAdmin(),
    Param('orgId', new ZodValidationPipe(uuidParamSchema)),
    Body(new ZodValidationPipe(adminActionReasonSchema)),
    Req(),
  )
  activateOrganization(admin, orgId, body, req) {
    return this.superAdmin.setOrganizationStatus(admin, orgId, 'ACTIVE', body.reason, req);
  }

  @Get('users')
  @RequirePlatformPermissions('users.view')
  @HttpCode(HttpStatus.OK)
  @Bind(Query(new ZodValidationPipe(listUsersQuerySchema)))
  listUsers(query) {
    return this.superAdmin.listUsers(query);
  }

  @Get('users/:userId')
  @RequirePlatformPermissions('users.view')
  @HttpCode(HttpStatus.OK)
  @Bind(Param('userId', new ZodValidationPipe(uuidParamSchema)))
  getUser(userId) {
    return this.superAdmin.getUserDetail(userId);
  }

  @Post('users/:userId/suspend')
  @RequirePlatformPermissions('users.manage')
  @HttpCode(HttpStatus.OK)
  @Bind(
    CurrentPlatformAdmin(),
    Param('userId', new ZodValidationPipe(uuidParamSchema)),
    Body(new ZodValidationPipe(adminActionReasonSchema)),
    Req(),
  )
  suspendUser(admin, userId, body, req) {
    return this.superAdmin.setUserStatus(admin, userId, 'SUSPENDED', body.reason, req);
  }

  @Post('users/:userId/reactivate')
  @RequirePlatformPermissions('users.manage')
  @HttpCode(HttpStatus.OK)
  @Bind(
    CurrentPlatformAdmin(),
    Param('userId', new ZodValidationPipe(uuidParamSchema)),
    Body(new ZodValidationPipe(adminActionReasonSchema)),
    Req(),
  )
  reactivateUser(admin, userId, body, req) {
    return this.superAdmin.setUserStatus(admin, userId, 'ACTIVE', body.reason, req);
  }

  @Post('users/:userId/revoke-sessions')
  @RequirePlatformPermissions('users.manage')
  @HttpCode(HttpStatus.OK)
  @Bind(
    CurrentPlatformAdmin(),
    Param('userId', new ZodValidationPipe(uuidParamSchema)),
    Body(new ZodValidationPipe(adminActionReasonSchema)),
    Req(),
  )
  revokeUserSessions(admin, userId, body, req) {
    return this.superAdmin.revokeUserSessions(admin, userId, body.reason, req);
  }

  @Get('campaigns')
  @RequirePlatformPermissions('campaigns.view')
  @HttpCode(HttpStatus.OK)
  @Bind(Query(new ZodValidationPipe(listCampaignsQuerySchema)))
  listCampaigns(query) {
    return this.superAdmin.listCampaigns(query);
  }

  @Get('campaigns/:campaignId')
  @RequirePlatformPermissions('campaigns.view')
  @HttpCode(HttpStatus.OK)
  @Bind(Param('campaignId', new ZodValidationPipe(uuidParamSchema)))
  getCampaign(campaignId) {
    return this.superAdmin.getCampaignDetail(campaignId);
  }

  @Get('smtp/status')
  @RequirePlatformPermissions('infrastructure.view')
  @HttpCode(HttpStatus.OK)
  getSmtpStatus() {
    return this.superAdmin.getSmtpStatus();
  }

  @Get('queues')
  @RequirePlatformPermissions('infrastructure.view')
  @HttpCode(HttpStatus.OK)
  getQueues() {
    return this.superAdmin.getQueuesStatus();
  }

  @Get('domains')
  @RequirePlatformPermissions('domains.view')
  @HttpCode(HttpStatus.OK)
  getDomains() {
    return this.superAdmin.getDomainsStatus();
  }

  @Get('abuse')
  @RequirePlatformPermissions('abuse.view')
  @HttpCode(HttpStatus.OK)
  @Bind(Query(new ZodValidationPipe(listAbuseQuerySchema)))
  getAbuse(query) {
    return this.superAdmin.getAbuseOverview(query);
  }

  @Get('system')
  @RequirePlatformPermissions('system.view')
  @HttpCode(HttpStatus.OK)
  getSystem() {
    return this.superAdmin.getSystemHealth();
  }

  @Get('audit-logs')
  @RequirePlatformPermissions('auditLogs.view')
  @HttpCode(HttpStatus.OK)
  @Bind(Query(new ZodValidationPipe(listAuditLogsQuerySchema)))
  listAuditLogs(query) {
    return this.superAdmin.listAuditLogs(query);
  }
}
