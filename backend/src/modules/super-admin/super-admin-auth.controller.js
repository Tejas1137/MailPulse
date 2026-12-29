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
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { RequireDistributedThrottle } from '../../common/rate-limit/distributed-throttler.guard';
import { Public } from '../../common/decorators/public.decorator';
import { ZodValidationPipe } from '../../common/utils/zod-validation.pipe';
import {
  mfaConfirmEnrollmentSchema,
  mfaDisableSchema,
  mfaRegenerateRecoverySchema,
  mfaStartEnrollmentSchema,
  mfaVerifyChallengeSchema,
  superAdminLoginSchema,
  uuidParamSchema,
} from './super-admin.schemas';
import {
  CurrentPlatformAdmin,
  SuperAdminPublic,
} from './super-admin-auth.decorators';
import { SuperAdminAuthGuard } from './super-admin-auth.guard';
import { SuperAdminAuthService } from './super-admin-auth.service';

@ApiTags('Super Admin Auth')
@Public() // Skips CUSTOMER JwtAuthGuard; protected strictly by SuperAdminAuthGuard below
@Controller('super-admin/auth')
@UseGuards(SuperAdminAuthGuard)
@Dependencies(SuperAdminAuthService)
export class SuperAdminAuthController {
  constructor(authService) {
    this.auth = authService;
  }

  @Post('login')
  @SuperAdminPublic()
  @RequireDistributedThrottle()
  @Throttle({ default: { ttl: 60000, limit: 10 } })
  @HttpCode(HttpStatus.OK)
  @Bind(Body(new ZodValidationPipe(superAdminLoginSchema)), Req(), Res({ passthrough: true }))
  login(body, req, res) {
    return this.auth.login(body, req, res);
  }

  @Post('mfa/challenge')
  @SuperAdminPublic()
  @RequireDistributedThrottle()
  @Throttle({ default: { ttl: 60000, limit: 10 } })
  @HttpCode(HttpStatus.OK)
  @Bind(Body(new ZodValidationPipe(mfaVerifyChallengeSchema)), Req(), Res({ passthrough: true }))
  verifyMfaChallenge(body, req, res) {
    return this.auth.verifyMfaChallenge(body, req, res);
  }

  @Get('mfa/status')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentPlatformAdmin())
  getMfaStatus(admin) {
    return this.auth.getMfaStatus(admin);
  }

  @Post('mfa/enroll/start')
  @RequireDistributedThrottle()
  @Throttle({ default: { ttl: 60000, limit: 5 } })
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentPlatformAdmin(), Body(new ZodValidationPipe(mfaStartEnrollmentSchema)), Req())
  startMfaEnrollment(admin, body, req) {
    return this.auth.startMfaEnrollment(admin, body, req);
  }

  @Post('mfa/enroll/confirm')
  @RequireDistributedThrottle()
  @Throttle({ default: { ttl: 60000, limit: 10 } })
  @HttpCode(HttpStatus.OK)
  @Bind(
    CurrentPlatformAdmin(),
    Body(new ZodValidationPipe(mfaConfirmEnrollmentSchema)),
    Req(),
    Res({ passthrough: true }),
  )
  confirmMfaEnrollment(admin, body, req, res) {
    return this.auth.confirmMfaEnrollment(admin, body, req, res);
  }

  @Post('mfa/recovery/regenerate')
  @RequireDistributedThrottle()
  @Throttle({ default: { ttl: 60000, limit: 5 } })
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentPlatformAdmin(), Body(new ZodValidationPipe(mfaRegenerateRecoverySchema)), Req())
  regenerateRecoveryCodes(admin, body, req) {
    return this.auth.regenerateRecoveryCodes(admin, body, req);
  }

  @Post('mfa/disable')
  @RequireDistributedThrottle()
  @Throttle({ default: { ttl: 60000, limit: 5 } })
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentPlatformAdmin(), Body(new ZodValidationPipe(mfaDisableSchema)), Req())
  disableMfa(admin, body, req) {
    return this.auth.disableMfa(admin, body, req);
  }

  @Post('refresh')
  @SuperAdminPublic()
  @RequireDistributedThrottle()
  @Throttle({ default: { ttl: 60000, limit: 30 } })
  @HttpCode(HttpStatus.OK)
  @Bind(Req(), Res({ passthrough: true }))
  refresh(req, res) {
    return this.auth.refresh(req, res);
  }

  @Post('logout')
  @SuperAdminPublic()
  @HttpCode(HttpStatus.OK)
  @Bind(Req(), Res({ passthrough: true }))
  logout(req, res) {
    return this.auth.logout(req, res);
  }

  @Post('logout-all')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentPlatformAdmin(), Req(), Res({ passthrough: true }))
  logoutAll(admin, req, res) {
    return this.auth.logoutAll(admin, req, res);
  }

  @Get('me')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentPlatformAdmin())
  getMe(admin) {
    return this.auth.getMe(admin);
  }

  @Get('sessions')
  @HttpCode(HttpStatus.OK)
  @Bind(CurrentPlatformAdmin())
  listSessions(admin) {
    return this.auth.listSessions(admin);
  }

  @Post('sessions/:sessionId/revoke')
  @HttpCode(HttpStatus.OK)
  @Bind(
    CurrentPlatformAdmin(),
    Param('sessionId', new ZodValidationPipe(uuidParamSchema)),
    Req(),
  )
  revokeSession(admin, sessionId, req) {
    return this.auth.revokeSession(admin, sessionId, req);
  }
}
