import {
  Dependencies,
  Injectable,
  ServiceUnavailableException,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  ThrottlerGuard,
  getOptionsToken,
  getStorageToken,
} from '@nestjs/throttler';

export const REQUIRE_DISTRIBUTED_THROTTLE_KEY = 'mp:requireDistributedThrottle';

/**
 * Marks a route/controller as requiring globally distributed (Redis-backed)
 * rate limiting. If Redis is unavailable, requests fail closed with HTTP 503
 * rather than silently weakening brute-force protection to per-instance memory.
 */
export function RequireDistributedThrottle() {
  return SetMetadata(REQUIRE_DISTRIBUTED_THROTTLE_KEY, true);
}

@Injectable()
@Dependencies(getOptionsToken(), getStorageToken(), Reflector)
export class DistributedThrottlerGuard extends ThrottlerGuard {
  constructor(options, storageService, reflector) {
    super(options, storageService, reflector);
  }

  async handleRequest(requestProps) {
    const {
      context,
      limit,
      ttl,
      throttler,
      blockDuration,
      getTracker,
      generateKey,
    } = requestProps;
    const { req, res } = this.getRequestResponse(context);
    const handler = context.getHandler();
    const classRef = context.getClass();

    const ignoreUserAgents =
      throttler.ignoreUserAgents ?? this.commonOptions.ignoreUserAgents;
    if (Array.isArray(ignoreUserAgents)) {
      for (const pattern of ignoreUserAgents) {
        pattern.lastIndex = 0;
        if (pattern.test(req.headers['user-agent'])) {
          return true;
        }
      }
    }

    const requireDistributed = Boolean(
      this.reflector.getAllAndOverride(REQUIRE_DISTRIBUTED_THROTTLE_KEY, [
        handler,
        classRef,
      ]),
    );

    if (
      requireDistributed &&
      typeof this.storageService.isDistributedAvailable === 'function' &&
      !this.storageService.isDistributedAvailable()
    ) {
      throw new ServiceUnavailableException({
        code: 'RATE_LIMIT_UNAVAILABLE',
        message: 'Authentication service is temporarily unavailable. Please retry shortly.',
      });
    }

    const tracker = await getTracker(req, context);
    const key = generateKey(context, tracker, throttler.name);
    const { totalHits, timeToExpire, isBlocked, timeToBlockExpire } =
      await this.storageService.increment(
        key,
        ttl,
        limit,
        blockDuration,
        throttler.name,
        { requireDistributed },
      );

    const getThrottlerSuffix = (name) => (name === 'default' ? '' : `-${name}`);
    const setHeaders =
      throttler.setHeaders ?? this.commonOptions.setHeaders ?? true;

    if (isBlocked) {
      if (setHeaders) {
        this.setResponseHeader(
          res,
          `Retry-After${getThrottlerSuffix(throttler.name)}`,
          timeToBlockExpire,
        );
      }
      await this.throwThrottlingException(context, {
        limit,
        ttl,
        key,
        tracker,
        totalHits,
        timeToExpire,
        isBlocked,
        timeToBlockExpire,
      });
    }

    if (setHeaders) {
      this.setResponseHeader(
        res,
        `${this.headerPrefix}-Limit${getThrottlerSuffix(throttler.name)}`,
        limit,
      );
      this.setResponseHeader(
        res,
        `${this.headerPrefix}-Remaining${getThrottlerSuffix(throttler.name)}`,
        Math.max(0, limit - totalHits),
      );
      this.setResponseHeader(
        res,
        `${this.headerPrefix}-Reset${getThrottlerSuffix(throttler.name)}`,
        timeToExpire,
      );
    }

    return true;
  }
}
