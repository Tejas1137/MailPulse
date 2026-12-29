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
  Req,
  Res,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { RequireDistributedThrottle } from '../../common/rate-limit/distributed-throttler.guard';
import { Public } from '../../common/decorators/public.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ZodValidationPipe } from '../../common/utils/zod-validation.pipe';
import { AuthService } from './auth.service';
import {
  loginSchema,
  registerSchema,
  sessionIdParamSchema,
} from './auth.schemas';

function getRequestMetadata(req) {
  return {
    userAgent: req?.headers?.['user-agent'] || null,
    ipAddress: req?.ip || req?.socket?.remoteAddress || null,
  };
}

@ApiTags('Auth')
@Controller('auth')
@Dependencies(AuthService)
export class AuthController {
  constructor(authService) {
    this.authService = authService;
  }

  @Public()
  @RequireDistributedThrottle()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Register a new user and initial organization' })
  @ApiResponse({ status: 201, description: 'User, organization, default roles, and session created' })
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({ status: 409, description: 'Email or organization slug already exists' })
  @Bind(Body(new ZodValidationPipe(registerSchema)), Req(), Res({ passthrough: true }))
  async register(body, req, res) {
    const result = await this.authService.register(body, getRequestMetadata(req));
    this.authService.setRefreshCookie(res, result.refreshToken, result.refreshExpiresAt);

    return {
      accessToken: result.accessToken,
      expiresIn: result.expiresIn,
      user: result.user,
      organization: result.organization,
      membership: result.membership,
    };
  }

  @Public()
  @RequireDistributedThrottle()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Authenticate user and issue access/refresh tokens' })
  @ApiResponse({ status: 200, description: 'Authenticated or organization selection required' })
  @ApiResponse({ status: 401, description: 'Invalid credentials or account locked' })
  @ApiResponse({ status: 403, description: 'Organization membership invalid' })
  @Bind(Body(new ZodValidationPipe(loginSchema)), Req(), Res({ passthrough: true }))
  async login(body, req, res) {
    const result = await this.authService.login(body, getRequestMetadata(req));

    if (result.requiresOrganizationSelection) {
      return result;
    }

    this.authService.setRefreshCookie(res, result.refreshToken, result.refreshExpiresAt);

    return {
      requiresOrganizationSelection: false,
      accessToken: result.accessToken,
      expiresIn: result.expiresIn,
      user: result.user,
      organization: result.organization,
      membership: result.membership,
    };
  }

  @Public()
  @RequireDistributedThrottle()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate refresh token cookie and issue a new access token' })
  @ApiResponse({ status: 200, description: 'Tokens rotated successfully' })
  @ApiResponse({ status: 401, description: 'Invalid, expired, or reused refresh token' })
  @Bind(Req(), Res({ passthrough: true }))
  async refresh(req, res) {
    this.authService.verifyCookieRequestOrigin(req);
    const rawRefreshToken = this.authService.extractRefreshCookie(req);

    try {
      const result = await this.authService.refresh(
        rawRefreshToken,
        getRequestMetadata(req),
      );
      this.authService.setRefreshCookie(res, result.refreshToken, result.refreshExpiresAt);

      return {
        accessToken: result.accessToken,
        expiresIn: result.expiresIn,
        user: result.user,
        organization: result.organization,
        membership: result.membership,
      };
    } catch (error) {
      this.authService.clearRefreshCookie(res);
      throw error;
    }
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revoke the current refresh session and clear the cookie' })
  @ApiResponse({ status: 200, description: 'Logged out safely' })
  @Bind(Req(), Res({ passthrough: true }))
  async logout(req, res) {
    this.authService.verifyCookieRequestOrigin(req);
    const rawRefreshToken = this.authService.extractRefreshCookie(req);
    const result = await this.authService.logout(rawRefreshToken);
    this.authService.clearRefreshCookie(res);
    return result;
  }

  @Post('logout-all')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Revoke all active sessions for the authenticated user' })
  @ApiResponse({ status: 200, description: 'All active sessions revoked' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @Bind(CurrentUser(), Res({ passthrough: true }))
  async logoutAll(currentUser, res) {
    const result = await this.authService.logoutAll(currentUser.userId);
    this.authService.clearRefreshCookie(res);
    return result;
  }

  @Get('me')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Get authenticated user profile, organization, and role' })
  @ApiResponse({ status: 200, description: 'Current authenticated user context' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @Bind(CurrentUser())
  me(currentUser) {
    return this.authService.getMe(currentUser);
  }

  @Get('sessions')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'List active sessions belonging to the authenticated user' })
  @ApiResponse({ status: 200, description: 'Active sessions list' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @Bind(CurrentUser())
  sessions(currentUser) {
    return this.authService.listActiveSessions(
      currentUser.userId,
      currentUser.sessionId,
    );
  }

  @Delete('sessions/:sessionId')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Revoke a specific session owned by the authenticated user' })
  @ApiParam({ name: 'sessionId', description: 'UUID of the session to revoke' })
  @ApiResponse({ status: 200, description: 'Session revoked' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Cannot revoke another user session' })
  @ApiResponse({ status: 404, description: 'Session not found' })
  @Bind(Param('sessionId', new ZodValidationPipe(sessionIdParamSchema)), CurrentUser())
  revokeSession(sessionId, currentUser) {
    return this.authService.revokeSession(currentUser.userId, sessionId);
  }
}
