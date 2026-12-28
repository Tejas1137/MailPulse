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
  Post,
  Query,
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
import { TemplateAssetsService } from './template-assets.service';
import {
  assetIdParamSchema,
  listAssetsQuerySchema,
} from './template-assets.schemas';

const MAX_UPLOAD_SIZE_BYTES = 5 * 1024 * 1024;

@ApiTags('Assets')
@ApiBearerAuth('bearer')
@Controller('assets')
@UseGuards(PermissionsGuard)
@Dependencies(TemplateAssetsService)
export class AssetsController {
  constructor(templateAssetsService) {
    this.templateAssetsService = templateAssetsService;
  }

  @Post('upload')
  @RequirePermissions('templates.create')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: {
        fileSize: MAX_UPLOAD_SIZE_BYTES,
        files: 1,
        fields: 5,
      },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', format: 'binary' },
        altText: { type: 'string', maxLength: 300 },
      },
    },
  })
  @ApiOperation({ summary: 'Upload an image asset into MySQL storage for the organization' })
  @ApiResponse({ status: 201, description: 'Asset uploaded and stored in MySQL' })
  @ApiResponse({ status: 400, description: 'Invalid image file or unsupported format' })
  @ApiResponse({ status: 403, description: 'Insufficient permissions' })
  @ApiResponse({ status: 413, description: 'Uploaded image exceeds 5 MB limit' })
  @Bind(CurrentUser(), UploadedFile(), Body())
  uploadAsset(currentUser, file, body) {
    return this.templateAssetsService.uploadAsset(currentUser, file, body);
  }

  @Get()
  @RequirePermissions('templates.view')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List image asset metadata for the authenticated organization' })
  @ApiResponse({ status: 200, description: 'Paginated asset metadata list (no binary data)' })
  @Bind(CurrentUser(), Query(new ZodValidationPipe(listAssetsQuerySchema)))
  listAssets(currentUser, query) {
    return this.templateAssetsService.listAssets(currentUser.organizationId, query);
  }

  @Get(':assetId')
  @RequirePermissions('templates.view')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get image asset metadata by ID for the authenticated organization' })
  @ApiParam({ name: 'assetId', description: 'UUID of the image asset' })
  @ApiResponse({ status: 200, description: 'Asset metadata' })
  @ApiResponse({ status: 404, description: 'Asset not found' })
  @Bind(CurrentUser(), Param('assetId', new ZodValidationPipe(assetIdParamSchema)))
  getAssetById(currentUser, assetId) {
    return this.templateAssetsService.getAssetById(currentUser.organizationId, assetId);
  }

  @Delete(':assetId')
  @RequirePermissions('templates.delete')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Soft-delete an image asset and revoke its public delivery URL' })
  @ApiParam({ name: 'assetId', description: 'UUID of the image asset' })
  @ApiResponse({ status: 200, description: 'Asset soft-deleted' })
  @ApiResponse({ status: 403, description: 'Insufficient permissions' })
  @ApiResponse({ status: 404, description: 'Asset not found' })
  @Bind(CurrentUser(), Param('assetId', new ZodValidationPipe(assetIdParamSchema)))
  deleteAsset(currentUser, assetId) {
    return this.templateAssetsService.deleteAsset(currentUser, assetId);
  }
}
