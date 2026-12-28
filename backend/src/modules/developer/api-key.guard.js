import {
  Dependencies,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../../database/prisma.service';
import { RedisRateLimiterService } from '../../common/rate-limit/redis-rate-limiter.service';
import {
  DEFAULT_API_RATE_LIMIT_PER_KEY,
  DEFAULT_API_RATE_LIMIT_PER_ORG,
} from './developer.constants';
import { hashApiKey, verifyApiKeyHash } from './developer-crypto.util';
import { EntitlementService } from '../billing/entitlement.service';
import { UsageMeteringService } from '../billing/usage-metering.service';
import { USAGE_METRICS } from '../billing/billing.constants';

export const REQUIRED_SCOPES_KEY = 'required_api_scopes';
export const RequireScopes = (...scopes) => SetMetadata(REQUIRED_SCOPES_KEY, scopes);

function extractApiKey(request) {
  const xKey = request?.headers?.['x-api-key'];
  if (typeof xKey === 'string' && xKey.trim().startsWith('mp_live_')) {
    return xKey.trim();
  }
  const authHeader = request?.headers?.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token.startsWith('mp_live_')) {
      return token;
    }
  }
  return null;
}

@Injectable()
@Dependencies(
  Reflector,
  PrismaService,
  ConfigService,
  RedisRateLimiterService,
  EntitlementService,
  UsageMeteringService,
)
export class ApiKeyGuard {
  constructor(
    reflector,
    prismaService,
    configService,
    rateLimiterService,
    entitlementService = null,
    usageMeteringService = null,
  ) {
    this.reflector = reflector;
    this.prisma = prismaService;
    this.configService = configService;
    this.rateLimiter = rateLimiterService;
    this.entitlements = entitlementService;
    this.usageMetering = usageMeteringService;
  }

  async canActivate(context) {
    const request = context.switchToHttp().getRequest();
    const rawKey = extractApiKey(request);

    if (!rawKey) {
      throw new UnauthorizedException({
        code: 'API_KEY_REQUIRED',
        message: 'A valid API key is required via Authorization Bearer or X-API-Key header.',
      });
    }

    const secret =
      this.configService.get('security.tokenHashSecret') ||
      this.configService.get('jwt.accessSecret');
    const candidateHash = hashApiKey(rawKey, secret);

    const keyRecord = await this.prisma.apiKey.findUnique({
      where: { keyHash: candidateHash },
      select: {
        id: true,
        organizationId: true,
        keyHash: true,
        scopes: true,
        status: true,
        expiresAt: true,
      },
    });

    if (!keyRecord || !verifyApiKeyHash(keyRecord.keyHash, candidateHash)) {
      throw new UnauthorizedException({
        code: 'INVALID_API_KEY',
        message: 'Invalid API key.',
      });
    }

    if (keyRecord.status !== 'ACTIVE') {
      throw new UnauthorizedException({
        code: 'API_KEY_REVOKED',
        message: 'This API key has been revoked or deactivated.',
      });
    }

    if (keyRecord.expiresAt && new Date(keyRecord.expiresAt) <= new Date()) {
      await this.prisma.apiKey
        .updateMany({
          where: { id: keyRecord.id, status: 'ACTIVE' },
          data: { status: 'EXPIRED' },
        })
        .catch(() => null);
      throw new UnauthorizedException({
        code: 'API_KEY_EXPIRED',
        message: 'This API key has expired.',
      });
    }

    // Per-key and per-organization Redis-backed rate limiting
    const [keyLimit, orgLimit] = await Promise.all([
      this.rateLimiter.checkLimit(`apikey:${keyRecord.id}`, {
        windowMs: 60000,
        maxRequests: DEFAULT_API_RATE_LIMIT_PER_KEY,
      }),
      this.rateLimiter.checkLimit(`apiorg:${keyRecord.organizationId}`, {
        windowMs: 60000,
        maxRequests: DEFAULT_API_RATE_LIMIT_PER_ORG,
      }),
    ]);

    if (!keyLimit.allowed || !orgLimit.allowed) {
      const retryAfter = Math.max(keyLimit.retryAfterSeconds || 0, orgLimit.retryAfterSeconds || 0, 1);
      throw new HttpException(
        {
          code: 'RATE_LIMITED',
          message: 'API rate limit exceeded.',
          retryAfterSeconds: retryAfter,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // Scope enforcement
    const requiredScopes =
      this.reflector.getAllAndOverride(REQUIRED_SCOPES_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) || [];
    const grantedScopes = new Set(Array.isArray(keyRecord.scopes) ? keyRecord.scopes : []);

    for (const scope of requiredScopes) {
      if (!grantedScopes.has(scope)) {
        throw new ForbiddenException({
          code: 'INSUFFICIENT_SCOPE',
          message: `API key is missing required scope "${scope}".`,
        });
      }
    }

    // Plan entitlement check for API request quota (respects SOFT vs HARD limitMode)
    if (this.entitlements) {
      await this.entitlements.assertWithinLimit(
        keyRecord.organizationId,
        USAGE_METRICS.API_REQUESTS,
        { increment: 1, enforceSubscriptionActive: false },
      );
    }

    // Attach trusted org context strictly derived from the validated key
    request.apiKeyContext = {
      apiKeyId: keyRecord.id,
      organizationId: keyRecord.organizationId,
      scopes: Array.from(grantedScopes),
    };

    // Idempotent persistent usage metering (never blocks response if logging fails)
    if (this.usageMetering) {
      const reqId =
        request?.headers?.['x-request-id'] ||
        request?.id ||
        `${keyRecord.id}:${Date.now()}:${Math.random().toString(36).slice(2, 10)}`;
      this.usageMetering
        .recordUsageEvent(this.prisma, {
          organizationId: keyRecord.organizationId,
          metricKey: USAGE_METRICS.API_REQUESTS,
          quantity: 1,
          sourceType: 'api_key',
          sourceId: keyRecord.id,
          idempotencyKey: `api_req:${reqId}`,
        })
        .catch(() => null);
    }

    // Update lastUsedAt + requestCount asynchronously (non-blocking)
    this.prisma.apiKey
      .update({
        where: { id: keyRecord.id },
        data: {
          lastUsedAt: new Date(),
          requestCount: { increment: 1 },
        },
      })
      .catch(() => null);

    return true;
  }
}
