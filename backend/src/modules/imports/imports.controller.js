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
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { memoryStorage } from 'multer';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { ZodValidationPipe } from '../../common/utils/zod-validation.pipe';
import { MAX_IMPORT_FILE_SIZE_BYTES } from './imports.constants';
import {
  confirmImportBodySchema,
  importTypeParamSchema,
  listImportErrorsQuerySchema,
  listImportsQuerySchema,
  sampleTemplateQuerySchema,
  uploadImportBodySchema,
  uuidParamSchema,
  validateImportBodySchema,
} from './imports.schemas';
import { ImportsService } from './imports.service';

@ApiTags('Imports')
@ApiBearerAuth('bearer')
@Controller('imports')
@UseGuards(PermissionsGuard)
@Dependencies(ImportsService)
export class ImportsController {
  constructor(importsService) {
    this.importsService = importsService;
  }

  @Get('templates/:type')
  @RequirePermissions('contacts.read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Download a sample CSV or XLSX import template' })
  @ApiParam({ name: 'type', enum: ['CONTACTS', 'LIST_MEMBERS', 'TAG_ASSIGNMENTS', 'CUSTOM_FIELDS'] })
  @Bind(
    Param('type', new ZodValidationPipe(importTypeParamSchema)),
    Query(new ZodValidationPipe(sampleTemplateQuerySchema)),
    Res(),
  )
  async downloadSampleTemplate(type, query, res) {
    const file = await this.importsService.getSampleTemplate(type, query.format);
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(200).end(file.buffer);
  }

  @Post('upload')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: {
        fileSize: MAX_IMPORT_FILE_SIZE_BYTES,
        files: 1,
        fields: 5,
      },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'type'],
      properties: {
        file: { type: 'string', format: 'binary' },
        type: { type: 'string', enum: ['CONTACTS', 'LIST_MEMBERS', 'TAG_ASSIGNMENTS', 'CUSTOM_FIELDS'] },
      },
    },
  })
  @ApiOperation({ summary: 'Upload a CSV or XLSX file for staged audience import (max 10 MB, 50,000 rows)' })
  @ApiResponse({ status: 201, description: 'Import job staged' })
  @ApiResponse({ status: 400, description: 'Invalid, empty, or malformed file' })
  @ApiResponse({ status: 413, description: 'File exceeds 10 MB limit' })
  @Bind(
    CurrentUser(),
    UploadedFile(),
    Body(new ZodValidationPipe(uploadImportBodySchema)),
  )
  uploadImport(currentUser, file, body) {
    return this.importsService.uploadImportFile(currentUser, file, body.type);
  }

  @Post(':importId/preview')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Parse headers, preview rows, and suggested mapping for a staged import' })
  @Bind(CurrentUser(), Param('importId', new ZodValidationPipe(uuidParamSchema)))
  previewImport(currentUser, importId) {
    return this.importsService.previewImport(currentUser, importId);
  }

  @Post(':importId/validate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Validate all rows against column mapping and config before queuing' })
  @Bind(
    CurrentUser(),
    Param('importId', new ZodValidationPipe(uuidParamSchema)),
    Body(new ZodValidationPipe(validateImportBodySchema)),
  )
  validateImport(currentUser, importId, body) {
    return this.importsService.validateImport(currentUser, importId, body);
  }

  @Post(':importId/confirm')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Queue background BullMQ processing for a staged import job' })
  @Bind(
    CurrentUser(),
    Param('importId', new ZodValidationPipe(uuidParamSchema)),
    Body(new ZodValidationPipe(confirmImportBodySchema)),
  )
  confirmImport(currentUser, importId, body) {
    return this.importsService.confirmImport(currentUser, importId, body);
  }

  @Get()
  @RequirePermissions('contacts.read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List import history for the authenticated organization' })
  @Bind(CurrentUser(), Query(new ZodValidationPipe(listImportsQuerySchema)))
  listImports(currentUser, query) {
    return this.importsService.listImports(currentUser.organizationId, query);
  }

  @Get(':importId')
  @RequirePermissions('contacts.read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get progress and final summary for an import job' })
  @Bind(CurrentUser(), Param('importId', new ZodValidationPipe(uuidParamSchema)))
  getImportById(currentUser, importId) {
    return this.importsService.getImportById(currentUser.organizationId, importId);
  }

  @Get(':importId/errors')
  @RequirePermissions('contacts.read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List row errors or download formula-safe CSV error report' })
  @Bind(
    CurrentUser(),
    Param('importId', new ZodValidationPipe(uuidParamSchema)),
    Query(new ZodValidationPipe(listImportErrorsQuerySchema)),
    Res(),
  )
  async getImportErrors(currentUser, importId, query, res) {
    const result = await this.importsService.getImportErrors(
      currentUser.organizationId,
      importId,
      query,
    );
    if (result.isCsv) {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.status(200).end(result.csv);
      return;
    }
    res.status(200).json({
      success: true,
      data: {
        items: result.items,
        pagination: result.pagination,
      },
    });
  }

  @Post(':importId/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel an uploaded, queued, or processing import job' })
  @Bind(CurrentUser(), Param('importId', new ZodValidationPipe(uuidParamSchema)))
  cancelImport(currentUser, importId) {
    return this.importsService.cancelImport(currentUser, importId);
  }
}
