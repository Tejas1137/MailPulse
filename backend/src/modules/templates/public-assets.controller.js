import {
  Bind,
  Controller,
  Dependencies,
  Get,
  Param,
  Res,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator';
import { TemplateAssetsService } from './template-assets.service';

@ApiTags('Public Assets')
@Controller('public/assets')
@Dependencies(TemplateAssetsService)
export class PublicAssetsController {
  constructor(templateAssetsService) {
    this.templateAssetsService = templateAssetsService;
  }

  @Public()
  @Get(':publicId/:token')
  @Throttle({ default: { limit: 120, ttl: 60000 } })
  @ApiOperation({ summary: 'Deliver a stored email image asset via unguessable token URL' })
  @ApiParam({ name: 'publicId', description: 'Public UUID identifier of the asset' })
  @ApiParam({ name: 'token', description: 'Unguessable HMAC-derived delivery token' })
  @ApiResponse({ status: 200, description: 'Raw image binary stream' })
  @ApiResponse({ status: 404, description: 'Asset not found or revoked' })
  @Bind(Param('publicId'), Param('token'), Res())
  async servePublicAsset(publicId, token, res) {
    const { mimeType, fileData } = await this.templateAssetsService.getPublicAssetBinary(
      publicId,
      token,
    );

    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Content-Security-Policy', "default-src 'none'");
    res.setHeader('Content-Length', String(fileData.length));
    res.status(200).end(fileData);
  }
}
