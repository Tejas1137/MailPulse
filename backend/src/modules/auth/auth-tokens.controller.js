import {
  Bind,
  Body,
  Controller,
  Dependencies,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { RequireDistributedThrottle } from '../../common/rate-limit/distributed-throttler.guard';
import { Public } from '../../common/decorators/public.decorator';
import { ZodValidationPipe } from '../../common/utils/zod-validation.pipe';
import { AuthTokensService } from './auth-tokens.service';
import {
  emailVerificationConfirmSchema,
  emailVerificationRequestSchema,
  passwordResetConfirmSchema,
  passwordResetRequestSchema,
} from './auth.schemas';

@ApiTags('Auth')
@Controller('auth')
@Dependencies(AuthTokensService)
export class AuthTokensController {
  constructor(authTokensService) {
    this.authTokensService = authTokensService;
  }

  @Public()
  @RequireDistributedThrottle()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('email-verification/request')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Request an email verification token (generic response)' })
  @ApiResponse({ status: 200, description: 'Generic acceptance response' })
  @Bind(Body(new ZodValidationPipe(emailVerificationRequestSchema)))
  requestEmailVerification(body) {
    return this.authTokensService.requestEmailVerification(body.email);
  }

  @Public()
  @RequireDistributedThrottle()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('email-verification/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Confirm email address using verification token' })
  @ApiResponse({ status: 200, description: 'Email verified successfully' })
  @ApiResponse({ status: 400, description: 'Invalid, expired, or used token' })
  @Bind(Body(new ZodValidationPipe(emailVerificationConfirmSchema)))
  confirmEmailVerification(body) {
    return this.authTokensService.confirmEmailVerification(body.token);
  }

  @Public()
  @RequireDistributedThrottle()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('password-reset/request')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Request a password reset token (generic response)' })
  @ApiResponse({ status: 200, description: 'Generic acceptance response' })
  @Bind(Body(new ZodValidationPipe(passwordResetRequestSchema)))
  requestPasswordReset(body) {
    return this.authTokensService.requestPasswordReset(body.email);
  }

  @Public()
  @RequireDistributedThrottle()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('password-reset/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reset password using token and revoke all active sessions' })
  @ApiResponse({ status: 200, description: 'Password reset and all sessions revoked' })
  @ApiResponse({ status: 400, description: 'Invalid token or weak password' })
  @Bind(Body(new ZodValidationPipe(passwordResetConfirmSchema)))
  confirmPasswordReset(body) {
    return this.authTokensService.confirmPasswordReset(body.token, body.password);
  }
}
