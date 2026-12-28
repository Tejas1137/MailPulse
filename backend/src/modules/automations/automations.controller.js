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
  createWorkflowSchema,
  listExecutionsQuerySchema,
  listWorkflowsQuerySchema,
  updateWorkflowSchema,
  uuidParamSchema,
} from './automations.schemas';
import { AutomationsService } from './automations.service';

@ApiTags('Automations')
@ApiBearerAuth('bearer')
@Controller('automations')
@UseGuards(PermissionsGuard)
@Dependencies(AutomationsService)
export class AutomationsController {
  constructor(automationsService) {
    this.automations = automationsService;
  }

  // Static routes MUST be declared above parameterized :id routes.

  @Get('summary')
  @RequirePermissions('automations.view')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser())
  getSummary(currentUser) {
    return this.automations.getSummary(currentUser.organizationId);
  }

  @Get('metadata')
  @RequirePermissions('automations.view')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser())
  getMetadata(currentUser) {
    return this.automations.getMetadata(currentUser.organizationId);
  }

  @Get('executions')
  @RequirePermissions('automations.view')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser(), Query(new ZodValidationPipe(listExecutionsQuerySchema)))
  listAllExecutions(currentUser, query) {
    return this.automations.listExecutions(currentUser.organizationId, null, query);
  }

  @Get('executions/:executionId')
  @RequirePermissions('automations.view')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser(), Param('executionId', new ZodValidationPipe(uuidParamSchema)))
  getExecution(currentUser, executionId) {
    return this.automations.getExecutionById(currentUser.organizationId, executionId);
  }

  @Post('executions/:executionId/retry')
  @RequirePermissions('automations.toggle')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser(), Param('executionId', new ZodValidationPipe(uuidParamSchema)))
  retryExecution(currentUser, executionId) {
    return this.automations.retryExecution(currentUser.organizationId, executionId);
  }

  @Get()
  @RequirePermissions('automations.view')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser(), Query(new ZodValidationPipe(listWorkflowsQuerySchema)))
  listWorkflows(currentUser, query) {
    return this.automations.listWorkflows(currentUser.organizationId, query);
  }

  @Post()
  @RequirePermissions('automations.create')
  @HttpCode(HttpStatus.CREATED)
  @Bind(CurrentUser(), Body(new ZodValidationPipe(createWorkflowSchema)))
  createWorkflow(currentUser, body) {
    return this.automations.createWorkflow(
      currentUser.organizationId,
      currentUser.userId || currentUser.id,
      body,
    );
  }

  @Get(':id')
  @RequirePermissions('automations.view')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser(), Param('id', new ZodValidationPipe(uuidParamSchema)))
  getWorkflow(currentUser, id) {
    return this.automations.getWorkflowById(currentUser.organizationId, id);
  }

  @Patch(':id')
  @RequirePermissions('automations.update')
  @HttpCode(HttpStatus.OK)
  @Bind(
    CurrentUser(),
    Param('id', new ZodValidationPipe(uuidParamSchema)),
    Body(new ZodValidationPipe(updateWorkflowSchema)),
  )
  updateWorkflow(currentUser, id, body) {
    return this.automations.updateWorkflow(
      currentUser.organizationId,
      currentUser.userId || currentUser.id,
      id,
      body,
    );
  }

  @Post(':id/validate')
  @RequirePermissions('automations.view')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser(), Param('id', new ZodValidationPipe(uuidParamSchema)))
  validateWorkflow(currentUser, id) {
    return this.automations.validateWorkflow(currentUser.organizationId, id);
  }

  @Post(':id/publish')
  @RequirePermissions('automations.toggle')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser(), Param('id', new ZodValidationPipe(uuidParamSchema)))
  publishWorkflow(currentUser, id) {
    return this.automations.publishWorkflow(
      currentUser.organizationId,
      currentUser.userId || currentUser.id,
      id,
    );
  }

  @Post(':id/pause')
  @RequirePermissions('automations.toggle')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser(), Param('id', new ZodValidationPipe(uuidParamSchema)))
  pauseWorkflow(currentUser, id) {
    return this.automations.pauseWorkflow(
      currentUser.organizationId,
      currentUser.userId || currentUser.id,
      id,
    );
  }

  @Post(':id/resume')
  @RequirePermissions('automations.toggle')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser(), Param('id', new ZodValidationPipe(uuidParamSchema)))
  resumeWorkflow(currentUser, id) {
    return this.automations.resumeWorkflow(
      currentUser.organizationId,
      currentUser.userId || currentUser.id,
      id,
    );
  }

  @Post(':id/cancel')
  @RequirePermissions('automations.toggle')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser(), Param('id', new ZodValidationPipe(uuidParamSchema)))
  cancelWorkflow(currentUser, id) {
    return this.automations.cancelWorkflow(
      currentUser.organizationId,
      currentUser.userId || currentUser.id,
      id,
    );
  }

  @Get(':id/executions')
  @RequirePermissions('automations.view')
  @HttpCode(HttpStatus.OK)
  @Bind(
    CurrentUser(),
    Param('id', new ZodValidationPipe(uuidParamSchema)),
    Query(new ZodValidationPipe(listExecutionsQuerySchema)),
  )
  listWorkflowExecutions(currentUser, id, query) {
    return this.automations.listExecutions(currentUser.organizationId, id, query);
  }
}
