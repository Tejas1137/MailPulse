import {
  Bind,
  Body,
  Controller,
  Dependencies,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { z } from 'zod';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { ZodValidationPipe } from '../../common/utils/zod-validation.pipe';
import { RssPreviewService } from './rss-preview.service';

const rssPreviewSchema = z
  .object({
    feedUrl: z
      .string({ required_error: 'RSS feed URL is required.' })
      .trim()
      .min(1, 'RSS feed URL is required.')
      .max(2048, 'RSS feed URL is too long.'),
  })
  .strict();

@ApiTags('Template RSS')
@ApiBearerAuth('bearer')
@Controller('templates/rss')
@UseGuards(PermissionsGuard)
@Dependencies(RssPreviewService)
export class RssPreviewController {
  constructor(rssPreviewService) {
    this.rssPreviewService = rssPreviewService;
  }

  @Post('preview')
  @RequirePermissions('templates.view')
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Validate and preview a public RSS/Atom feed (SSRF-protected)' })
  @ApiResponse({ status: 200, description: 'Sanitized feed metadata and recent articles' })
  @ApiResponse({ status: 400, description: 'Invalid, restricted, or oversized feed URL' })
  @Bind(Body(new ZodValidationPipe(rssPreviewSchema)))
  previewFeed(body) {
    return this.rssPreviewService.previewFeed(body.feedUrl);
  }
}
