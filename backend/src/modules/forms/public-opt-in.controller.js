import {
  Bind,
  Body,
  Controller,
  Dependencies,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { Public } from '../../common/decorators/public.decorator';
import { ZodValidationPipe } from '../../common/utils/zod-validation.pipe';
import { DoubleOptInService } from './double-opt-in.service';

const confirmOptInSchema = z
  .object({
    token: z.string().trim().min(20, 'Invalid confirmation token.').max(256),
  })
  .strict();

@ApiTags('Public Opt-In')
@Controller('public/opt-in')
@Dependencies(DoubleOptInService)
export class PublicOptInController {
  constructor(doubleOptInService) {
    this.doubleOptIn = doubleOptInService;
  }

  @Post('confirm')
  @Public()
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @Bind(Body(new ZodValidationPipe(confirmOptInSchema)))
  confirm(body) {
    return this.doubleOptIn.confirmToken(body.token);
  }
}
