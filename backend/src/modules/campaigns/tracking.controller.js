import {
  BadRequestException,
  Bind,
  Controller,
  Dependencies,
  Get,
  Headers,
  Param,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../../common/decorators/public.decorator';
import { TRANSPARENT_PIXEL_GIF } from './tracking-token.util';
import { TrackingService } from './tracking.service';

@ApiTags('Public Email Tracking')
@Controller('public/track')
@Dependencies(TrackingService)
export class TrackingController {
  constructor(trackingService) {
    this.tracking = trackingService;
  }

  @Get('open/:token')
  @Public()
  @Throttle({ default: { limit: 120, ttl: 60000 } })
  @ApiOperation({ summary: 'Privacy-aware 1x1 open tracking pixel' })
  @Bind(Param('token'), Headers('user-agent'), Res())
  async trackOpen(token, userAgent, res) {
    await this.tracking.recordOpen(token, { userAgent }).catch(() => null);
    res.setHeader('Content-Type', 'image/gif');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(200).end(TRANSPARENT_PIXEL_GIF);
  }

  @Get('click/:token')
  @Public()
  @Throttle({ default: { limit: 120, ttl: 60000 } })
  @ApiOperation({ summary: 'Signed click tracking redirect (HTTP/HTTPS only)' })
  @Bind(Param('token'), Headers('user-agent'), Res())
  async trackClick(token, userAgent, res) {
    const resolved = await this.tracking.resolveAndRecordClick(token, { userAgent });
    if (!resolved || !resolved.destinationUrl) {
      throw new BadRequestException('Invalid or unsafe tracking link.');
    }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.redirect(302, resolved.destinationUrl);
  }
}
