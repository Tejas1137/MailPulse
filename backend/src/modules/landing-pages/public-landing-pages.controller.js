import {
  Bind,
  Controller,
  Dependencies,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../../common/decorators/public.decorator';
import { ZodValidationPipe } from '../../common/utils/zod-validation.pipe';
import { slugParamSchema } from './landing-pages.schemas';
import { LandingPagesService } from './landing-pages.service';

@ApiTags('Public Landing Pages')
@Controller('public/landing-pages')
@Dependencies(LandingPagesService)
export class PublicLandingPagesController {
  constructor(landingPagesService) {
    this.landingPages = landingPagesService;
  }

  @Get(':slug')
  @Public()
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  @Bind(Param('slug', new ZodValidationPipe(slugParamSchema)))
  getPublicPage(slug) {
    return this.landingPages.getPublicPageBySlug(slug);
  }

  @Post(':slug/view')
  @Public()
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  @Bind(Param('slug', new ZodValidationPipe(slugParamSchema)), Req())
  recordView(slug, req) {
    const ip =
      (typeof req?.headers?.['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0]?.trim()
        : '') ||
      req?.ip ||
      'unknown';
    const userAgent = req?.headers?.['user-agent'] || '';
    return this.landingPages.recordPublicView(slug, { ip, userAgent });
  }
}
