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
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../../common/decorators/public.decorator';
import { ZodValidationPipe } from '../../common/utils/zod-validation.pipe';
import { publicSubmitSchema, slugParamSchema } from './forms.schemas';
import { FormsService } from './forms.service';

@ApiTags('Public Forms')
@Controller('public/forms')
@Dependencies(FormsService)
export class PublicFormsController {
  constructor(formsService) {
    this.forms = formsService;
  }

  @Get(':slug')
  @Public()
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  @Bind(Param('slug', new ZodValidationPipe(slugParamSchema)))
  getPublicForm(slug) {
    return this.forms.getPublicFormBySlug(slug);
  }

  @Post(':slug/submit')
  @Public()
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @Bind(
    Param('slug', new ZodValidationPipe(slugParamSchema)),
    Body(new ZodValidationPipe(publicSubmitSchema)),
    Req(),
  )
  submitPublicForm(slug, body, req) {
    const ip =
      (typeof req?.headers?.['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0]?.trim()
        : '') ||
      req?.ip ||
      'unknown';
    const userAgent = req?.headers?.['user-agent'] || '';
    return this.forms.submitPublicForm(slug, body, { ip, userAgent });
  }
}
