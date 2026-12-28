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
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { ZodValidationPipe } from '../../common/utils/zod-validation.pipe';
import {
  createSegmentSchema,
  listSegmentsQuerySchema,
  previewSegmentSchema,
  segmentContactsQuerySchema,
  updateSegmentSchema,
  uuidParamSchema,
} from './segments.schemas';
import { SegmentsService } from './segments.service';

@ApiTags('Segments')
@ApiBearerAuth('bearer')
@Controller('segments')
@UseGuards(PermissionsGuard)
@Dependencies(SegmentsService)
export class SegmentsController {
  constructor(segmentsService) {
    this.segmentsService = segmentsService;
  }

  @Get('fields')
  @RequirePermissions('segments.read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List segment filter fields, allowed operators, and org options' })
  @Bind(CurrentUser())
  getFields(currentUser) {
    return this.segmentsService.getFieldMetadata(currentUser.organizationId);
  }

  @Post('preview')
  @RequirePermissions('segments.read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Preview matching contacts and campaign-eligible counts without saving' })
  @ApiResponse({ status: 400, description: 'Invalid filter configuration' })
  @Bind(CurrentUser(), Body(new ZodValidationPipe(previewSegmentSchema)))
  preview(currentUser, body) {
    return this.segmentsService.previewSegment(currentUser.organizationId, body);
  }

  @Get()
  @RequirePermissions('segments.read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List saved audience segments for the authenticated organization' })
  @Bind(CurrentUser(), Query(new ZodValidationPipe(listSegmentsQuerySchema)))
  list(currentUser, query) {
    return this.segmentsService.listSegments(currentUser.organizationId, query);
  }

  @Post()
  @RequirePermissions('segments.manage')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new dynamic saved audience segment' })
  @Bind(CurrentUser(), Body(new ZodValidationPipe(createSegmentSchema)))
  create(currentUser, body) {
    return this.segmentsService.createSegment(currentUser, body);
  }

  @Get(':segmentId')
  @RequirePermissions('segments.read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get a saved segment definition by ID' })
  @Bind(CurrentUser(), Param('segmentId', new ZodValidationPipe(uuidParamSchema)))
  getById(currentUser, segmentId) {
    return this.segmentsService.getSegmentById(currentUser.organizationId, segmentId);
  }

  @Patch(':segmentId')
  @RequirePermissions('segments.manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update a saved segment definition' })
  @Bind(
    CurrentUser(),
    Param('segmentId', new ZodValidationPipe(uuidParamSchema)),
    Body(new ZodValidationPipe(updateSegmentSchema)),
  )
  update(currentUser, segmentId, body) {
    return this.segmentsService.updateSegment(currentUser, segmentId, body);
  }

  @Post(':segmentId/duplicate')
  @RequirePermissions('segments.manage')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Duplicate an existing saved segment' })
  @Bind(CurrentUser(), Param('segmentId', new ZodValidationPipe(uuidParamSchema)))
  duplicate(currentUser, segmentId) {
    return this.segmentsService.duplicateSegment(currentUser, segmentId);
  }

  @Delete(':segmentId')
  @RequirePermissions('segments.manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Soft-delete a saved segment' })
  @Bind(CurrentUser(), Param('segmentId', new ZodValidationPipe(uuidParamSchema)))
  remove(currentUser, segmentId) {
    return this.segmentsService.deleteSegment(currentUser.organizationId, segmentId);
  }

  @Get(':segmentId/count')
  @RequirePermissions('segments.read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Recalculate and return total and campaign-eligible counts for a segment' })
  @Bind(CurrentUser(), Param('segmentId', new ZodValidationPipe(uuidParamSchema)))
  getCount(currentUser, segmentId) {
    return this.segmentsService.getSegmentCount(currentUser.organizationId, segmentId);
  }

  @Get(':segmentId/contacts')
  @RequirePermissions('segments.read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List paginated contacts matching a saved segment' })
  @Bind(
    CurrentUser(),
    Param('segmentId', new ZodValidationPipe(uuidParamSchema)),
    Query(new ZodValidationPipe(segmentContactsQuerySchema)),
  )
  getContacts(currentUser, segmentId, query) {
    return this.segmentsService.getSegmentContacts(currentUser.organizationId, segmentId, query);
  }
}
