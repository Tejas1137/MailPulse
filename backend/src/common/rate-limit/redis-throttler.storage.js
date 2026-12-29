import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ThrottlerStorageService } from '@nestjs/throttler';
import Redis from 'ioredis';
import { getRedisConnectionOptions } from '../../config/redis.config';

const DEFAULT_TTL_MS = 60000;
const DEFAULT_LIMIT = 120;
const WARN_INTERVAL_MS = 30000;

// Atomic Redis Lua script implementing @nestjs/throttler v6 storage contract.
// Shares hit counts and block states across multiple backend replicas safely.
const THROTTLE_INCREMENT_LUA = `
local hitsKey = KEYS[1]
local blockKey = KEYS[2]
local ttl = tonumber(ARGV[1])
local limit = tonumber(ARGV[2])
local blockDuration = tonumber(ARGV[3])

-- Explicit limit == 0 denies all requests immediately without failing open.
if limit == 0 then
  local zeroBlock = blockDuration > 0 and blockDuration or ttl
  return {1, ttl, 1, zeroBlock}
end

local blockedTtl = redis.call("PTTL", blockKey)
if blockedTtl > 0 then
  local existingHits = tonumber(redis.call("GET", hitsKey) or (limit + 1))
  local hitsTtl = redis.call("PTTL", hitsKey)
  if hitsTtl < 0 then hitsTtl = blockedTtl end
  return {existingHits, hitsTtl, 1, blockedTtl}
end

local current = redis.call("INCR", hitsKey)
if current == 1 then
  redis.call("PEXPIRE", hitsKey, ttl)
end
local hitsTtl = redis.call("PTTL", hitsKey)
if hitsTtl < 0 then
  redis.call("PEXPIRE", hitsKey, ttl)
  hitsTtl = ttl
end

if current > limit then
  if blockDuration > 0 then
    redis.call("SET", blockKey, "1", "PX", blockDuration)
    -- When blockDuration < ttl, reset hitsKey so traffic gets a fresh window once block expires
    -- instead of triggering immediate repeated lockouts on the very next request.
    if blockDuration < ttl then
      redis.call("DEL", hitsKey)
    end
    return {current, hitsTtl, 1, blockDuration}
  end
  -- blockDuration == 0: keep blocking for the remainder of the current ttl window.
  return {current, hitsTtl, 1, hitsTtl}
end

return {current, hitsTtl, 0, 0}
`;

export function validateThrottleArgs(ttl, limit, blockDuration) {
  const rawTtl = ttl === undefined || ttl === null ? DEFAULT_TTL_MS : ttl;
  if (typeof rawTtl !== 'number' || !Number.isFinite(rawTtl) || rawTtl <= 0) {
    throw new Error('Throttle ttl must be a finite positive number (milliseconds).');
  }
  const safeTtl = Math.ceil(rawTtl);

  const rawLimit = limit === undefined || limit === null ? DEFAULT_LIMIT : limit;
  if (
    typeof rawLimit !== 'number' ||
    !Number.isFinite(rawLimit) ||
    !Number.isInteger(rawLimit) ||
    rawLimit < 0
  ) {
    throw new Error('Throttle limit must be a finite non-negative integer.');
  }

  const rawBlock =
    blockDuration === undefined || blockDuration === null ? safeTtl : blockDuration;
  if (typeof rawBlock !== 'number' || !Number.isFinite(rawBlock) || rawBlock < 0) {
    throw new Error('Throttle blockDuration must be a finite non-negative number (milliseconds).');
  }
  const safeBlock = Math.ceil(rawBlock);

  return {
    ttlMs: safeTtl,
    limit: rawLimit,
    blockDurationMs: safeBlock,
  };
}

function makeDistributedUnavailableError() {
  return new ServiceUnavailableException({
    code: 'RATE_LIMIT_UNAVAILABLE',
    message: 'Authentication service is temporarily unavailable. Please retry shortly.',
  });
}

@Injectable()
export class RedisThrottlerStorage {
  constructor(options = {}) {
    this.logger = new Logger(RedisThrottlerStorage.name);
    this.fallback = new ThrottlerStorageService();
    this.redis = options.redisClient || null;
    this.redisAvailable = Boolean(options.redisReady);
    this._lastWarnAt = 0;
    this._ownsClient = !options.redisClient;
    this._destroyed = false;

    if (!this.redis && options.autoConnect !== false) {
      this._initRedis();
    }
  }

  isDistributedAvailable() {
    return Boolean(this.redis && this.redisAvailable && !this._destroyed);
  }

  _logDegraded(reason, code = null) {
    const now = Date.now();
    if (now - this._lastWarnAt < WARN_INTERVAL_MS) {
      return;
    }
    this._lastWarnAt = now;
    const suffix = code ? ` (code=${code})` : '';
    this.logger.warn(
      JSON.stringify({
        event: 'rate_limiter_redis_unavailable',
        reason,
        mode: 'local-fallback-only',
        distributedProtection: false,
      }) + suffix,
    );
  }

  _markUnavailable(reason, code = null) {
    this.redisAvailable = false;
    this._logDegraded(reason, code);
  }

  _initRedis() {
    try {
      const redisOptions = getRedisConnectionOptions({
        enableOfflineQueue: false,
        maxRetriesPerRequest: 1,
        connectTimeout: 2000,
        commandTimeout: 2000,
      });
      this.redis = new Redis(redisOptions);
      this._bindRedisEvents(this.redis);
      this.redis.connect().catch((err) => {
        if (!this._destroyed) {
          this._markUnavailable('initial_connect_failed', err?.code || 'connect_error');
        }
      });
    } catch (err) {
      this._markUnavailable('init_failed', err?.code || 'init_error');
    }
  }

  _bindRedisEvents(client) {
    if (!client || typeof client.on !== 'function') {
      return;
    }
    client.on('ready', () => {
      const wasUnavailable = !this.redisAvailable;
      this.redisAvailable = true;
      if (wasUnavailable && !this._destroyed) {
        this.logger.log(
          JSON.stringify({
            event: 'rate_limiter_redis_ready',
            mode: 'redis',
            distributedProtection: true,
          }),
        );
      }
    });
    client.on('reconnecting', () => {
      if (!this._destroyed) {
        this._markUnavailable('redis_reconnecting');
      }
    });
    client.on('error', (err) => {
      if (!this._destroyed) {
        this._markUnavailable('redis_error', err?.code || 'error');
      }
    });
    client.on('close', () => {
      if (!this._destroyed) {
        this._markUnavailable('redis_closed');
      }
    });
  }

  async increment(key, ttl, limit, blockDuration, throttlerName, options = {}) {
    const validated = validateThrottleArgs(ttl, limit, blockDuration);
    const requireDistributed = Boolean(options?.requireDistributed);
    const safeName = String(throttlerName || 'default').slice(0, 40);
    const safeKey = String(key || 'anon').slice(0, 180);
    const hitsKey = `mp:thr:${safeName}:${safeKey}:h`;
    const blockKey = `mp:thr:${safeName}:${safeKey}:b`;

    if (this.isDistributedAvailable()) {
      try {
        const res = await this.redis.eval(
          THROTTLE_INCREMENT_LUA,
          2,
          hitsKey,
          blockKey,
          String(validated.ttlMs),
          String(validated.limit),
          String(validated.blockDurationMs),
        );
        const totalHits = Number(res?.[0] ?? 1);
        const hitsTtlMs = Math.max(0, Number(res?.[1] ?? validated.ttlMs));
        const isBlocked = Number(res?.[2] ?? 0) === 1;
        const blockTtlMs = Math.max(0, Number(res?.[3] ?? 0));

        return {
          totalHits,
          timeToExpire: Math.ceil(hitsTtlMs / 1000),
          isBlocked,
          timeToBlockExpire: Math.ceil(blockTtlMs / 1000),
        };
      } catch (err) {
        this._markUnavailable('redis_eval_failed', err?.code || 'eval_error');
        if (requireDistributed) {
          throw makeDistributedUnavailableError();
        }
      }
    } else if (requireDistributed) {
      this._logDegraded('distributed_required_unavailable');
      throw makeDistributedUnavailableError();
    }

    // Explicit per-instance local fallback ONLY for non-sensitive routes.
    // This is NOT globally distributed across multiple replicas.
    this._logDegraded('using_local_memory_fallback');
    return this.fallback.increment(
      key,
      validated.ttlMs,
      validated.limit,
      validated.blockDurationMs,
      throttlerName,
    );
  }

  async onModuleDestroy() {
    if (this._destroyed) {
      return;
    }
    this._destroyed = true;
    this.redisAvailable = false;

    if (typeof this.fallback?.onApplicationShutdown === 'function') {
      this.fallback.onApplicationShutdown();
    }

    if (this.redis && this._ownsClient) {
      const client = this.redis;
      this.redis = null;
      try {
        if (client.status !== 'end') {
          await client.quit();
        }
      } catch {
        try {
          client.disconnect();
        } catch {
          // Ignore disconnect errors during shutdown.
        }
      }
    }
  }
}

export { THROTTLE_INCREMENT_LUA };
