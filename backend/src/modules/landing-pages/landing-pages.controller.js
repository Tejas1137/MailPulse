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
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { ZodValidationPipe } from '../../common/utils/zod-validation.pipe';
import {
  analyticsQuerySchema,
  createLandingPageSchema,
  listLandingPagesQuerySchema,
  updateLandingPageSchema,
  uuidParamSchema,
} from './landing-pages.schemas';
import { LandingPagesService } from './landing-pages.service';

@ApiTags('Landing Pages')
@ApiBearerAuth('bearer')
@Controller('landing-pages')
@UseGuards(PermissionsGuard)
@Dependencies(LandingPagesService)
export class LandingPagesController {
  constructor(landingPagesService) {
    this.landingPages = landingPagesService;
  }

  @Get()
  @RequirePermissions('forms.view')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser(), Query(new ZodValidationPipe(listLandingPagesQuerySchema)))
  list(currentUser, query) {
    return this.landingPages.listPages(currentUser.organizationId, query);
  }

  @Post()
  @RequirePermissions('forms.create')
  @HttpCode(HttpStatus.CREATED)
  @Bind(CurrentUser(), Body(new ZodValidationPipe(createLandingPageSchema)))
  create(currentUser, body) {
    return this.landingPages.createPage(
      currentUser.organizationId,
      currentUser.userId || currentUser.id,
      body,
    );
  }

  @Get(':id')
  @RequirePermissions('forms.view')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser(), Param('id', new ZodValidationPipe(uuidParamSchema)))
  getById(currentUser, id) {
    return this.landingPages.getPageById(currentUser.organizationId, id);
  }

  @Patch(':id')
  @RequirePermissions('forms.update')
  @HttpCode(HttpStatus.OK)
  @Bind(
    CurrentUser(),
    Param('id', new ZodValidationPipe(uuidParamSchema)),
    Body(new ZodValidationPipe(updateLandingPageSchema)),
  )
  update(currentUser, id, body) {
    return this.landingPages.updatePage(
      currentUser.organizationId,
      currentUser.userId || currentUser.id,
      id,
      body,
    );
  }

  @Post(':id/duplicate')
  @RequirePermissions('forms.create')
  @HttpCode(HttpStatus.CREATED)
  @Bind(CurrentUser(), Param('id', new ZodValidationPipe(uuidParamSchema)))
  duplicate(currentUser, id) {
    return this.landingPages.duplicatePage(
      currentUser.organizationId,
      currentUser.userId || currentUser.id,
      id,
    );
  }

  @Post(':id/publish')
  @RequirePermissions('forms.publish')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser(), Param('id', new ZodValidationPipe(uuidParamSchema)))
  publish(currentUser, id) {
    return this.landingPages.publishPage(
      currentUser.organizationId,
      currentUser.userId || currentUser.id,
      id,
    );
  }

  @Post(':id/unpublish')
  @RequirePermissions('forms.publish')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser(), Param('id', new ZodValidationPipe(uuidParamSchema)))
  unpublish(currentUser, id) {
    return this.landingPages.unpublishPage(
      currentUser.organizationId,
      currentUser.userId || currentUser.id,
      id,
    );
  }

  @Post(':id/archive')
  @RequirePermissions('forms.publish')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentUser(), Param('id', new ZodValidationPipe(uuidParamSchema)))
  archive(currentUser, id) {
    return this.landingPages.archivePage(
      currentUser.organizationId,
      currentUser.userId || currentUser.id,
      id,
    );
  }

  @Get(':id/analytics/export')
  @RequirePermissions('forms.submissions.export')
  @Bind(
    CurrentUser(),
    Param('id', new ZodValidationPipe(uuidParamSchema)),
    Query(new ZodValidationPipe(analyticsQuerySchema)),
    Res(),
  )
  async exportAnalytics(currentUser, id, query, res) {
    const result = await this.landingPages.exportPageAnalyticsCsv(
      currentUser.organizationId,
      id,
      query,
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
    return res.status(HttpStatus.OK).send(result.csv);
  }

  @Get(':id/analytics')
  @RequirePermissions('forms.submissions.view')
  @HttpCode(HttpStatus.OK)
  @Bind(
    CurrentUser(),
    Param('id', new ZodValidationPipe(uuidParamSchema)),
    Query(new ZodValidationPipe(analyticsQuerySchema)),
  )
  analytics(currentUser, id, query) {
    return this.landingPages.getPageAnalytics(currentUser.organizationId, id, query);
  }
}
