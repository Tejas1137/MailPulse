import { Injectable, Logger } from '@nestjs/common';
import Redis from 'ioredis';
import { getRedisConnectionOptions } from '../../config/redis.config';
import { createPublicRateLimiter } from '../../modules/forms/forms-security.util';

// Atomic INCR + conditional PEXPIRE + PTTL Lua script so multi-instance
// deployments enforce consistent rate limits without race conditions.
const ATOMIC_RATE_LIMIT_LUA = `
local current = redis.call("INCR", KEYS[1])
if current == 1 then
  redis.call("PEXPIRE", KEYS[1], ARGV[1])
end
local ttl = redis.call("PTTL", KEYS[1])
if ttl < 0 then
  redis.call("PEXPIRE", KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
return {current, ttl}
`;

@Injectable()
export class RedisRateLimiterService {
  constructor() {
    this.logger = new Logger(RedisRateLimiterService.name);
    this.redis = null;
    this.redisAvailable = false;
    this._lastWarnAt = 0;
    this._fallbackLimiters = new Map();
    this._initRedis();
  }

  _initRedis() {
    try {
      const options = getRedisConnectionOptions({
        enableOfflineQueue: false,
        maxRetriesPerRequest: 1,
        connectTimeout: 2000,
      });
      this.redis = new Redis(options);
      this.redis.on('ready', () => {
        this.redisAvailable = true;
      });
      this.redis.on('error', () => {
        this.redisAvailable = false;
      });
      this.redis.on('close', () => {
        this.redisAvailable = false;
      });
      this.redis.connect().catch(() => {
        this.redisAvailable = false;
      });
    } catch {
      this.redisAvailable = false;
    }
  }

  _getFallback(windowMs, maxRequests) {
    const id = `${windowMs}:${maxRequests}`;
    if (!this._fallbackLimiters.has(id)) {
      this._fallbackLimiters.set(id, createPublicRateLimiter({ windowMs, maxRequests }));
    }
    return this._fallbackLimiters.get(id);
  }

  /**
   * Checks a privacy-safe rate-limit bucket (NO raw IP or PII should be passed in `key`).
   * Returns { allowed, remaining, retryAfterSeconds, backend: 'redis' | 'memory-fallback' }.
   */
  async checkLimit(key, { windowMs = 60000, maxRequests = 10 } = {}) {
    const safeKey = `mp:rl:${String(key).slice(0, 180)}`;

    if (this.redis && this.redisAvailable) {
      try {
        const result = await this.redis.eval(
          ATOMIC_RATE_LIMIT_LUA,
          1,
          safeKey,
          String(windowMs),
        );
        const count = Number(result?.[0] || 1);
        const pttl = Number(result?.[1] || windowMs);
        const allowed = count <= maxRequests;
        return {
          allowed,
          remaining: Math.max(0, maxRequests - count),
          retryAfterSeconds: allowed ? 0 : Math.max(1, Math.ceil(pttl / 1000)),
          backend: 'redis',
        };
      } catch (err) {
        this.redisAvailable = false;
        const now = Date.now();
        if (now - this._lastWarnAt > 30000) {
          this._lastWarnAt = now;
          this.logger.warn(`Redis rate limiter unavailable, using memory fallback: ${err?.code || 'error'}`);
        }
      }
    }

    const fallback = this._getFallback(windowMs, maxRequests).check(safeKey);
    return { ...fallback, backend: 'memory-fallback' };
  }

  async onModuleDestroy() {
    if (this.redis) {
      try {
        await this.redis.quit();
      } catch {
        this.redis.disconnect();
      }
      this.redis = null;
      this.redisAvailable = false;
    }
  }
}
