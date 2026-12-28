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
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { ZodValidationPipe } from '../../common/utils/zod-validation.pipe';
import {
  createFormSchema,
  listFormsQuerySchema,
  listSubmissionsQuerySchema,
  updateFormSchema,
  uuidParamSchema,
} from './forms.schemas';
import { FormsService } from './forms.service';

@ApiTags('Forms')
@ApiBearerAuth('bearer')
@Controller('forms')
@UseGuards(PermissionsGuard)
@Dependencies(FormsService)
export class FormsController {
  constructor(formsService) {
    this.forms = formsService;
  }

  // Static routes MUST be placed above parameterized :formId routes.

  @Get('metadata')
  @RequirePermissions('forms.view')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser())
  getMetadata(currentUser) {
    return this.forms.getMetadata(currentUser.organizationId);
  }

  @Get()
  @RequirePermissions('forms.view')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser(), Query(new ZodValidationPipe(listFormsQuerySchema)))
  listForms(currentUser, query) {
    return this.forms.listForms(currentUser.organizationId, query);
  }

  @Post()
  @RequirePermissions('forms.create')
  @HttpCode(HttpStatus.CREATED)
  @Bind(CurrentUser(), Body(new ZodValidationPipe(createFormSchema)))
  createForm(currentUser, body) {
    return this.forms.createForm(
      currentUser.organizationId,
      currentUser.userId || currentUser.id,
      body,
    );
  }

  @Get(':formId')
  @RequirePermissions('forms.view')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser(), Param('formId', new ZodValidationPipe(uuidParamSchema)))
  getForm(currentUser, formId) {
    return this.forms.getFormById(currentUser.organizationId, formId);
  }

  @Patch(':formId')
  @RequirePermissions('forms.update')
  @HttpCode(HttpStatus.OK)
  @Bind(
    CurrentUser(),
    Param('formId', new ZodValidationPipe(uuidParamSchema)),
    Body(new ZodValidationPipe(updateFormSchema)),
  )
  updateForm(currentUser, formId, body) {
    return this.forms.updateForm(
      currentUser.organizationId,
      currentUser.userId || currentUser.id,
      formId,
      body,
    );
  }

  @Post(':formId/duplicate')
  @RequirePermissions('forms.create')
  @HttpCode(HttpStatus.CREATED)
  @Bind(CurrentUser(), Param('formId', new ZodValidationPipe(uuidParamSchema)))
  duplicateForm(currentUser, formId) {
    return this.forms.duplicateForm(
      currentUser.organizationId,
      currentUser.userId || currentUser.id,
      formId,
    );
  }

  @Post(':formId/validate')
  @RequirePermissions('forms.view')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser(), Param('formId', new ZodValidationPipe(uuidParamSchema)))
  validateForm(currentUser, formId) {
    return this.forms.validateForm(currentUser.organizationId, formId);
  }

  @Post(':formId/publish')
  @RequirePermissions('forms.publish')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser(), Param('formId', new ZodValidationPipe(uuidParamSchema)))
  publishForm(currentUser, formId) {
    return this.forms.publishForm(
      currentUser.organizationId,
      currentUser.userId || currentUser.id,
      formId,
    );
  }

  @Post(':formId/pause')
  @RequirePermissions('forms.publish')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser(), Param('formId', new ZodValidationPipe(uuidParamSchema)))
  pauseForm(currentUser, formId) {
    return this.forms.pauseForm(
      currentUser.organizationId,
      currentUser.userId || currentUser.id,
      formId,
    );
  }

  @Post(':formId/archive')
  @RequirePermissions('forms.publish')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser(), Param('formId', new ZodValidationPipe(uuidParamSchema)))
  archiveForm(currentUser, formId) {
    return this.forms.archiveForm(
      currentUser.organizationId,
      currentUser.userId || currentUser.id,
      formId,
    );
  }

  @Delete(':formId')
  @RequirePermissions('forms.delete')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser(), Param('formId', new ZodValidationPipe(uuidParamSchema)))
  deleteForm(currentUser, formId) {
    return this.forms.deleteForm(currentUser.organizationId, formId);
  }

  @Get(':formId/submissions/summary')
  @RequirePermissions('forms.submissions.view')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser(), Param('formId', new ZodValidationPipe(uuidParamSchema)))
  getSubmissionsSummary(currentUser, formId) {
    return this.forms.getSubmissionsSummary(currentUser.organizationId, formId);
  }

  @Get(':formId/submissions/export')
  @RequirePermissions('forms.submissions.export')
  @Bind(
    CurrentUser(),
    Param('formId', new ZodValidationPipe(uuidParamSchema)),
    Query(new ZodValidationPipe(listSubmissionsQuerySchema)),
    Res(),
  )
  async exportSubmissions(currentUser, formId, query, res) {
    const result = await this.forms.exportSubmissionsCsv(
      currentUser.organizationId,
      formId,
      query,
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
    return res.status(HttpStatus.OK).send(result.csv);
  }

  @Get(':formId/submissions')
  @RequirePermissions('forms.submissions.view')
  @HttpCode(HttpStatus.OK)
  @Bind(
    CurrentUser(),
    Param('formId', new ZodValidationPipe(uuidParamSchema)),
    Query(new ZodValidationPipe(listSubmissionsQuerySchema)),
  )
  listSubmissions(currentUser, formId, query) {
    return this.forms.listSubmissions(currentUser.organizationId, formId, query);
  }
}
