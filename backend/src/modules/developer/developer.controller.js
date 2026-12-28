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
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { ZodValidationPipe } from '../../common/utils/zod-validation.pipe';
import {
  createApiKeySchema,
  createWebhookSchema,
  paginationQuerySchema,
  updateWebhookSchema,
  uuidParamSchema,
} from './developer.schemas';
import { DeveloperService } from './developer.service';

@ApiTags('Developer')
@ApiBearerAuth('bearer')
@Controller('developer')
@UseGuards(PermissionsGuard)
@Dependencies(DeveloperService)
export class DeveloperController {
  constructor(developerService) {
    this.developer = developerService;
  }

  @Get('metadata')
  @RequirePermissions('developer.apiKeys.view')
  @HttpCode(HttpStatus.OK)
  getMetadata() {
    return this.developer.getMetadata();
  }

  @Get('api-keys')
  @RequirePermissions('developer.apiKeys.view')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser())
  listApiKeys(currentUser) {
    return this.developer.listApiKeys(currentUser.organizationId);
  }

  @Post('api-keys')
  @RequirePermissions('developer.apiKeys.create')
  @HttpCode(HttpStatus.CREATED)
  @Bind(CurrentUser(), Body(new ZodValidationPipe(createApiKeySchema)))
  createApiKey(currentUser, body) {
    return this.developer.createApiKey(
      currentUser.organizationId,
      currentUser.userId || currentUser.id,
      body,
    );
  }

  @Post('api-keys/:id/revoke')
  @RequirePermissions('developer.apiKeys.revoke')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser(), Param('id', new ZodValidationPipe(uuidParamSchema)))
  revokeApiKey(currentUser, id) {
    return this.developer.revokeApiKey(
      currentUser.organizationId,
      currentUser.userId || currentUser.id,
      id,
    );
  }

  @Get('audit-logs')
  @RequirePermissions('developer.apiKeys.view')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser(), Query(new ZodValidationPipe(paginationQuerySchema)))
  listAuditLogs(currentUser, query) {
    return this.developer.listAuditLogs(currentUser.organizationId, query);
  }

  @Get('webhooks')
  @RequirePermissions('developer.webhooks.view')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser())
  listWebhooks(currentUser) {
    return this.developer.listWebhooks(currentUser.organizationId);
  }

  @Post('webhooks')
  @RequirePermissions('developer.webhooks.manage')
  @HttpCode(HttpStatus.CREATED)
  @Bind(CurrentUser(), Body(new ZodValidationPipe(createWebhookSchema)))
  createWebhook(currentUser, body) {
    return this.developer.createWebhook(
      currentUser.organizationId,
      currentUser.userId || currentUser.id,
      body,
    );
  }

  @Post('webhooks/deliveries/:deliveryId/retry')
  @RequirePermissions('developer.webhooks.replay')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser(), Param('deliveryId', new ZodValidationPipe(uuidParamSchema)))
  retryDelivery(currentUser, deliveryId) {
    return this.developer.retryDelivery(
      currentUser.organizationId,
      currentUser.userId || currentUser.id,
      deliveryId,
    );
  }

  @Patch('webhooks/:id')
  @RequirePermissions('developer.webhooks.manage')
  @HttpCode(HttpStatus.OK)
  @Bind(
    CurrentUser(),
    Param('id', new ZodValidationPipe(uuidParamSchema)),
    Body(new ZodValidationPipe(updateWebhookSchema)),
  )
  updateWebhook(currentUser, id, body) {
    return this.developer.updateWebhook(
      currentUser.organizationId,
      currentUser.userId || currentUser.id,
      id,
      body,
    );
  }

  @Post('webhooks/:id/pause')
  @RequirePermissions('developer.webhooks.manage')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser(), Param('id', new ZodValidationPipe(uuidParamSchema)))
  pauseWebhook(currentUser, id) {
    return this.developer.setWebhookStatus(
      currentUser.organizationId,
      currentUser.userId || currentUser.id,
      id,
      'PAUSED',
    );
  }

  @Post('webhooks/:id/resume')
  @RequirePermissions('developer.webhooks.manage')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser(), Param('id', new ZodValidationPipe(uuidParamSchema)))
  resumeWebhook(currentUser, id) {
    return this.developer.setWebhookStatus(
      currentUser.organizationId,
      currentUser.userId || currentUser.id,
      id,
      'ACTIVE',
    );
  }

  @Delete('webhooks/:id')
  @RequirePermissions('developer.webhooks.manage')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser(), Param('id', new ZodValidationPipe(uuidParamSchema)))
  deleteWebhook(currentUser, id) {
    return this.developer.deleteWebhook(
      currentUser.organizationId,
      currentUser.userId || currentUser.id,
      id,
    );
  }

  @Get('webhooks/:id/deliveries')
  @RequirePermissions('developer.webhooks.deliveries')
  @HttpCode(HttpStatus.OK)
  @Bind(
    CurrentUser(),
    Param('id', new ZodValidationPipe(uuidParamSchema)),
    Query(new ZodValidationPipe(paginationQuerySchema)),
  )
  listDeliveries(currentUser, id, query) {
    return this.developer.listDeliveries(currentUser.organizationId, id, query);
  }
}
