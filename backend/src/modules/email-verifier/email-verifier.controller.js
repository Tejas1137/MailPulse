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
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { memoryStorage } from 'multer';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { ZodValidationPipe } from '../../common/utils/zod-validation.pipe';
import { MAX_VERIFIER_UPLOAD_BYTES } from './email-file-parser.util';
import {
  checkSingleEmailSchema,
  createVerificationBatchSchema,
  listBatchesQuerySchema,
  listResultsQuerySchema,
  uploadVerificationFileBodySchema,
  uuidParamSchema,
} from './email-verifier.schemas';
import { EmailVerifierService } from './email-verifier.service';

@ApiTags('Email Verifier')
@ApiBearerAuth('bearer')
@Controller('email-verifier')
@UseGuards(PermissionsGuard)
@Dependencies(EmailVerifierService)
export class EmailVerifierController {
  constructor(emailVerifierService) {
    this.verifier = emailVerifierService;
  }

  @Get('status')
  @RequirePermissions('contacts.read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Check verification provider readiness (never exposes API keys)' })
  getStatus() {
    return this.verifier.getStatus();
  }

  @Get('stats')
  @RequirePermissions('contacts.read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get aggregated email verification counts for the organization' })
  @Bind(CurrentUser())
  getStats(currentUser) {
    return this.verifier.getSummaryStats(currentUser.organizationId);
  }

  @Post('check')
  @RequirePermissions('contacts.update')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify a single email address (reuses fresh org result unless forceRecheck)' })
  @ApiResponse({ status: 503, description: 'PROVIDER_NOT_CONFIGURED or provider outage' })
  @Bind(CurrentUser(), Body(new ZodValidationPipe(checkSingleEmailSchema)))
  checkSingle(currentUser, body) {
    return this.verifier.checkSingleEmail(currentUser.organizationId, body);
  }

  @Post('batches')
  @RequirePermissions('contacts.import')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Queue a bulk email verification batch in BullMQ' })
  @Bind(CurrentUser(), Body(new ZodValidationPipe(createVerificationBatchSchema)))
  createBatch(currentUser, body) {
    return this.verifier.createBatch(currentUser, body);
  }

  @Post('batches/upload/preview')
  @RequirePermissions('contacts.import')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_VERIFIER_UPLOAD_BYTES, files: 1, fields: 5 },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', format: 'binary' },
        emailColumn: { type: 'string' },
      },
    },
  })
  @ApiOperation({ summary: 'Preview uploaded Excel/CSV/TSV/TXT file before queueing verification' })
  @Bind(UploadedFile(), Body(new ZodValidationPipe(uploadVerificationFileBodySchema)))
  previewBatchFile(file, body) {
    return this.verifier.previewBatchFile(file, body);
  }

  @Post('batches/upload')
  @RequirePermissions('contacts.import')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @HttpCode(HttpStatus.ACCEPTED)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_VERIFIER_UPLOAD_BYTES, files: 1, fields: 5 },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', format: 'binary' },
        emailColumn: { type: 'string' },
        filename: { type: 'string' },
      },
    },
  })
  @ApiOperation({ summary: 'Upload Excel/CSV/TSV/TXT file and queue a bulk verification batch' })
  @ApiResponse({ status: 503, description: 'PROVIDER_NOT_CONFIGURED or provider outage' })
  @Bind(
    CurrentUser(),
    UploadedFile(),
    Body(new ZodValidationPipe(uploadVerificationFileBodySchema)),
  )
  uploadBatchFile(currentUser, file, body) {
    return this.verifier.createBatchFromFile(currentUser, file, body);
  }

  @Get('batches')
  @RequirePermissions('contacts.read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List verification batch history for the authenticated organization' })
  @Bind(CurrentUser(), Query(new ZodValidationPipe(listBatchesQuerySchema)))
  listBatches(currentUser, query) {
    return this.verifier.listBatches(currentUser.organizationId, query);
  }

  @Get('batches/:batchId')
  @RequirePermissions('contacts.read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get progress and reporting totals for a verification batch' })
  @Bind(CurrentUser(), Param('batchId', new ZodValidationPipe(uuidParamSchema)))
  getBatch(currentUser, batchId) {
    return this.verifier.getBatchById(currentUser.organizationId, batchId);
  }

  @Get('batches/:batchId/results')
  @RequirePermissions('contacts.read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List or export CSV results for a verification batch' })
  @Bind(
    CurrentUser(),
    Param('batchId', new ZodValidationPipe(uuidParamSchema)),
    Query(new ZodValidationPipe(listResultsQuerySchema)),
    Res(),
  )
  async getBatchResults(currentUser, batchId, query, res) {
    const result = await this.verifier.listResults(
      currentUser.organizationId,
      query,
      batchId,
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
      data: { items: result.items, pagination: result.pagination },
    });
  }

  @Get('results')
  @RequirePermissions('contacts.read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Search, filter, or export all verification results for the organization' })
  @Bind(
    CurrentUser(),
    Query(new ZodValidationPipe(listResultsQuerySchema)),
    Res(),
  )
  async listResults(currentUser, query, res) {
    const result = await this.verifier.listResults(currentUser.organizationId, query);
    if (result.isCsv) {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.status(200).end(result.csv);
      return;
    }
    res.status(200).json({
      success: true,
      data: { items: result.items, pagination: result.pagination },
    });
  }

  @Get('results/:verificationId')
  @RequirePermissions('contacts.read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get detailed sanitized verification record by ID' })
  @Bind(CurrentUser(), Param('verificationId', new ZodValidationPipe(uuidParamSchema)))
  getResult(currentUser, verificationId) {
    return this.verifier.getResultById(currentUser.organizationId, verificationId);
  }
}
