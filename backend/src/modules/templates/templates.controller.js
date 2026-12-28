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
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { ZodValidationPipe } from '../../common/utils/zod-validation.pipe';
import { TemplatesService } from './templates.service';
import {
  compileTemplateSchema,
  createTemplateSchema,
  listTemplatesQuerySchema,
  templateIdParamSchema,
  updateTemplateSchema,
} from './templates.schemas';

@ApiTags('Templates')
@ApiBearerAuth('bearer')
@Controller('templates')
@UseGuards(PermissionsGuard)
@Dependencies(TemplatesService)
export class TemplatesController {
  constructor(templatesService) {
    this.templatesService = templatesService;
  }

  @Get()
  @RequirePermissions('templates.view')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List email templates for the authenticated organization' })
  @ApiResponse({ status: 200, description: 'Paginated templates list' })
  @Bind(CurrentUser(), Query(new ZodValidationPipe(listTemplatesQuerySchema)))
  listTemplates(currentUser, query) {
    return this.templatesService.listTemplates(currentUser.organizationId, query);
  }

  @Post()
  @RequirePermissions('templates.create')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new email template with server-side MJML compilation' })
  @ApiResponse({ status: 201, description: 'Template created' })
  @ApiResponse({ status: 400, description: 'Invalid template payload or design JSON' })
  @Bind(CurrentUser(), Body(new ZodValidationPipe(createTemplateSchema)))
  createTemplate(currentUser, body) {
    return this.templatesService.createTemplate(currentUser, body);
  }

  @Get(':templateId')
  @RequirePermissions('templates.view')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get a single email template by ID' })
  @ApiParam({ name: 'templateId', description: 'UUID of the email template' })
  @ApiResponse({ status: 200, description: 'Template details including design JSON and compiled HTML' })
  @ApiResponse({ status: 404, description: 'Template not found' })
  @Bind(CurrentUser(), Param('templateId', new ZodValidationPipe(templateIdParamSchema)))
  getTemplate(currentUser, templateId) {
    return this.templatesService.getTemplateById(currentUser.organizationId, templateId);
  }

  @Patch(':templateId')
  @RequirePermissions('templates.update')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update an email template and recompile HTML when needed' })
  @ApiParam({ name: 'templateId', description: 'UUID of the email template' })
  @ApiResponse({ status: 200, description: 'Template updated' })
  @ApiResponse({ status: 404, description: 'Template not found' })
  @Bind(
    CurrentUser(),
    Param('templateId', new ZodValidationPipe(templateIdParamSchema)),
    Body(new ZodValidationPipe(updateTemplateSchema)),
  )
  updateTemplate(currentUser, templateId, body) {
    return this.templatesService.updateTemplate(currentUser, templateId, body);
  }

  @Post(':templateId/duplicate')
  @RequirePermissions('templates.create')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Duplicate an email template inside the same organization' })
  @ApiParam({ name: 'templateId', description: 'UUID of the source template' })
  @ApiResponse({ status: 201, description: 'Template duplicated as DRAFT' })
  @ApiResponse({ status: 404, description: 'Template not found' })
  @Bind(CurrentUser(), Param('templateId', new ZodValidationPipe(templateIdParamSchema)))
  duplicateTemplate(currentUser, templateId) {
    return this.templatesService.duplicateTemplate(currentUser, templateId);
  }

  @Delete(':templateId')
  @RequirePermissions('templates.delete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Soft delete an email template' })
  @ApiParam({ name: 'templateId', description: 'UUID of the email template' })
  @ApiResponse({ status: 200, description: 'Template soft deleted' })
  @ApiResponse({ status: 404, description: 'Template not found' })
  @Bind(CurrentUser(), Param('templateId', new ZodValidationPipe(templateIdParamSchema)))
  deleteTemplate(currentUser, templateId) {
    return this.templatesService.deleteTemplate(currentUser, templateId);
  }

  @Post(':templateId/compile')
  @RequirePermissions('templates.view')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Compile saved or draft design JSON into responsive email HTML' })
  @ApiParam({ name: 'templateId', description: 'UUID of the email template' })
  @ApiResponse({ status: 200, description: 'Compiled responsive HTML and plain-text fallback' })
  @ApiResponse({ status: 404, description: 'Template not found' })
  @Bind(
    CurrentUser(),
    Param('templateId', new ZodValidationPipe(templateIdParamSchema)),
    Body(new ZodValidationPipe(compileTemplateSchema)),
  )
  compileTemplate(currentUser, templateId, body) {
    return this.templatesService.compileTemplate(
      currentUser.organizationId,
      templateId,
      body,
    );
  }
}
