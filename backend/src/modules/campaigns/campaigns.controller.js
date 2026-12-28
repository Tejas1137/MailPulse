import {
  Bind,
  Body,
  Controller,
  Delete,
  Dependencies,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { ZodValidationPipe } from '../../common/utils/zod-validation.pipe';
import {
  createCampaignSchema,
  listCampaignRecipientsQuerySchema,
  listCampaignsQuerySchema,
  previewCampaignRecipientsSchema,
  updateCampaignSchema,
  uuidParamSchema,
  validateCampaignBodySchema,
} from './campaigns.schemas';
import { CampaignAnalyticsService } from './campaign-analytics.service';
import { CampaignSendingService } from './campaign-sending.service';
import { CampaignsService } from './campaigns.service';

@ApiTags('Campaigns')
@ApiBearerAuth('bearer')
@Controller('campaigns')
@UseGuards(PermissionsGuard)
@Dependencies(CampaignsService, CampaignSendingService, CampaignAnalyticsService)
export class CampaignsController {
  constructor(campaignsService, campaignSendingService, campaignAnalyticsService) {
    this.campaigns = campaignsService;
    this.sending = campaignSendingService;
    this.analytics = campaignAnalyticsService;
  }

  @Get()
  @RequirePermissions('campaigns.read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List campaigns for the authenticated organization' })
  @Bind(CurrentUser(), Query(new ZodValidationPipe(listCampaignsQuerySchema)))
  list(currentUser, query) {
    return this.campaigns.listCampaigns(currentUser.organizationId, query);
  }

  @Post()
  @RequirePermissions('campaigns.create')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new draft campaign (no emails are sent in Phase 10A)' })
  @Bind(CurrentUser(), Body(new ZodValidationPipe(createCampaignSchema)))
  create(currentUser, body) {
    return this.campaigns.createCampaign(currentUser, body);
  }

  @Get(':campaignId')
  @RequirePermissions('campaigns.read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get campaign details including selected template metadata' })
  @Bind(CurrentUser(), Param('campaignId', new ZodValidationPipe(uuidParamSchema)))
  getById(currentUser, campaignId) {
    return this.campaigns.getCampaignById(currentUser.organizationId, campaignId);
  }

  @Patch(':campaignId')
  @RequirePermissions('campaigns.update')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update a draft or ready campaign with optimistic locking' })
  @ApiResponse({ status: 409, description: 'Concurrent modification version conflict' })
  @Bind(
    CurrentUser(),
    Param('campaignId', new ZodValidationPipe(uuidParamSchema)),
    Body(new ZodValidationPipe(updateCampaignSchema)),
  )
  update(currentUser, campaignId, body) {
    return this.campaigns.updateCampaign(currentUser, campaignId, body);
  }

  @Delete(':campaignId')
  @RequirePermissions('campaigns.delete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Soft delete a campaign' })
  @Bind(CurrentUser(), Param('campaignId', new ZodValidationPipe(uuidParamSchema)))
  remove(currentUser, campaignId) {
    return this.campaigns.deleteCampaign(currentUser.organizationId, campaignId);
  }

  @Post(':campaignId/duplicate')
  @RequirePermissions('campaigns.create')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Duplicate a campaign as a fresh DRAFT' })
  @Bind(CurrentUser(), Param('campaignId', new ZodValidationPipe(uuidParamSchema)))
  duplicate(currentUser, campaignId) {
    return this.campaigns.duplicateCampaign(currentUser, campaignId);
  }

  @Post(':campaignId/recipients/preview')
  @RequirePermissions('campaigns.read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Preview mutually-exclusive recipient eligibility counts and rows' })
  @Bind(
    CurrentUser(),
    Param('campaignId', new ZodValidationPipe(uuidParamSchema)),
    Body(new ZodValidationPipe(previewCampaignRecipientsSchema)),
  )
  previewRecipients(currentUser, campaignId, body) {
    return this.campaigns.previewRecipients(currentUser.organizationId, campaignId, body);
  }

  @Get(':campaignId/recipients')
  @RequirePermissions('campaigns.read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List paginated recipients and exclusion breakdown for a campaign' })
  @Bind(
    CurrentUser(),
    Param('campaignId', new ZodValidationPipe(uuidParamSchema)),
    Query(new ZodValidationPipe(listCampaignRecipientsQuerySchema)),
  )
  getRecipients(currentUser, campaignId, query) {
    return this.campaigns.getCampaignRecipients(currentUser.organizationId, campaignId, query);
  }

  @Post(':campaignId/validate')
  @RequirePermissions('campaigns.update')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Validate campaign readiness and optionally transition DRAFT to READY' })
  @Bind(
    CurrentUser(),
    Param('campaignId', new ZodValidationPipe(uuidParamSchema)),
    Body(new ZodValidationPipe(validateCampaignBodySchema)),
  )
  validate(currentUser, campaignId, body) {
    return this.campaigns.validateCampaign(currentUser, campaignId, body);
  }

  @Post(':campaignId/queue')
  @RequirePermissions('campaigns.send')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Validate and queue a campaign for SMTP sending (requires SMTP_ENABLED=true)' })
  @Bind(
    CurrentUser(),
    Param('campaignId', new ZodValidationPipe(uuidParamSchema)),
    Body(),
  )
  queue(currentUser, campaignId, body) {
    return this.sending.queueCampaign(currentUser, campaignId, body || {});
  }

  @Post(':campaignId/schedule')
  @RequirePermissions('campaigns.schedule')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Schedule a validated campaign using organization IANA timezone' })
  @Bind(
    CurrentUser(),
    Param('campaignId', new ZodValidationPipe(uuidParamSchema)),
    Body(),
  )
  schedule(currentUser, campaignId, body) {
    return this.sending.scheduleCampaign(currentUser, campaignId, body || {});
  }

  @Post(':campaignId/pause')
  @RequirePermissions('campaigns.send')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Pause a queued, scheduled, or sending campaign' })
  @Bind(CurrentUser(), Param('campaignId', new ZodValidationPipe(uuidParamSchema)))
  pause(currentUser, campaignId) {
    return this.sending.pauseCampaign(currentUser, campaignId);
  }

  @Post(':campaignId/resume')
  @RequirePermissions('campaigns.send')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Resume a paused campaign' })
  @Bind(CurrentUser(), Param('campaignId', new ZodValidationPipe(uuidParamSchema)))
  resume(currentUser, campaignId) {
    return this.sending.resumeCampaign(currentUser, campaignId);
  }

  @Post(':campaignId/cancel')
  @RequirePermissions('campaigns.manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel a campaign and pending/queued recipients' })
  @Bind(CurrentUser(), Param('campaignId', new ZodValidationPipe(uuidParamSchema)))
  cancel(currentUser, campaignId) {
    return this.sending.cancelCampaign(currentUser, campaignId);
  }

  @Get(':campaignId/sending-status')
  @RequirePermissions('campaigns.read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get real-time DB-backed sending status, counts, and recent events' })
  @Bind(CurrentUser(), Param('campaignId', new ZodValidationPipe(uuidParamSchema)))
  getSendingStatus(currentUser, campaignId) {
    return this.sending.getSendingStatus(currentUser.organizationId, campaignId);
  }

  @Get(':campaignId/recipients/:recipientId')
  @RequirePermissions('campaigns.read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get delivery attempt details for a single campaign recipient' })
  @Bind(
    CurrentUser(),
    Param('campaignId', new ZodValidationPipe(uuidParamSchema)),
    Param('recipientId', new ZodValidationPipe(uuidParamSchema)),
  )
  getRecipientDetail(currentUser, campaignId, recipientId) {
    return this.sending.getRecipientDetail(currentUser.organizationId, campaignId, recipientId);
  }

  @Get(':campaignId/analytics')
  @RequirePermissions('campaigns.read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get delivery, bounce, tracked open/click, and trend analytics' })
  @Bind(
    CurrentUser(),
    Param('campaignId', new ZodValidationPipe(uuidParamSchema)),
    Query(),
  )
  getAnalytics(currentUser, campaignId, query) {
    return this.analytics.getCampaignAnalytics(currentUser.organizationId, campaignId, query || {});
  }

  @Get(':campaignId/analytics/export')
  @RequirePermissions('campaigns.read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Export campaign analytics events as safe CSV' })
  @Bind(
    CurrentUser(),
    Param('campaignId', new ZodValidationPipe(uuidParamSchema)),
    Query(),
    Res(),
  )
  async exportAnalytics(currentUser, campaignId, query, res) {
    const file = await this.analytics.exportCampaignAnalyticsCsv(
      currentUser.organizationId,
      campaignId,
      query || {},
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(200).end(file.csv);
  }

  @Get(':campaignId/activity')
  @RequirePermissions('campaigns.read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List paginated, filterable campaign recipient events' })
  @Bind(
    CurrentUser(),
    Param('campaignId', new ZodValidationPipe(uuidParamSchema)),
    Query(),
  )
  getActivity(currentUser, campaignId, query) {
    return this.analytics.getCampaignActivity(currentUser.organizationId, campaignId, query || {});
  }
}
