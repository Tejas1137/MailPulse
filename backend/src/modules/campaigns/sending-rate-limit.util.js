import { Dependencies, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RedisService } from '../../queues/redis.service';

@Injectable()
@Dependencies(ConfigService, RedisService)
export class SendingRateLimitService {
  constructor(configService, redisService) {
    this.configService = configService;
    this.redisService = redisService;
    this.logger = new Logger(SendingRateLimitService.name);
  }

  getLimits() {
    const warmupEnabled = Boolean(this.configService.get('campaignSending.warmupEnabled'));
    const configuredDaily = this.configService.get('campaignSending.dailyQuota') || 2000;
    const warmupDaily = this.configService.get('campaignSending.warmupDailyLimit') || 100;
    return {
      orgMaxPerHour: this.configService.get('campaignSending.orgMaxPerHour') || 500,
      smtpMaxPerMinute: this.configService.get('campaignSending.smtpMaxPerMinute') || 30,
      domainMaxPerMinute: this.configService.get('campaignSending.domainMaxPerMinute') || 10,
      dailyQuota: warmupEnabled ? Math.min(configuredDaily, warmupDaily) : configuredDaily,
      sendDelayMs: this.configService.get('campaignSending.sendDelayMs') ?? 500,
      workerConcurrency: this.configService.get('campaignSending.workerConcurrency') || 2,
      warmupEnabled,
      warmupDailyLimit: warmupDaily,
    };
  }

  async _incrementWindow(key, ttlSeconds) {
    const client = this.redisService?.getClient?.();
    if (!client) return 1;
    const count = await client.incr(key);
    if (count === 1) {
      await client.expire(key, ttlSeconds);
    }
    return count;
  }

  async checkAndConsume({ organizationId, recipientEmail }) {
    const limits = this.getLimits();
    const now = new Date();
    const minuteBucket = now.toISOString().slice(0, 16);
    const hourBucket = now.toISOString().slice(0, 13);
    const dayBucket = now.toISOString().slice(0, 10);
    const domain = String(recipientEmail || '').split('@')[1]?.toLowerCase() || 'unknown';

    try {
      const [smtpMin, orgHour, domMin, orgDay] = await Promise.all([
        this._incrementWindow(`mp:rl:smtp:min:${minuteBucket}`, 75),
        this._incrementWindow(`mp:rl:org:${organizationId}:hr:${hourBucket}`, 3700),
        this._incrementWindow(`mp:rl:dom:${domain}:min:${minuteBucket}`, 75),
        this._incrementWindow(`mp:rl:org:${organizationId}:day:${dayBucket}`, 86500),
      ]);

      if (orgDay > limits.dailyQuota) {
        return { allowed: false, reason: 'DAILY_QUOTA_EXCEEDED', retryAfterMs: 60000 };
      }
      if (orgHour > limits.orgMaxPerHour) {
        return { allowed: false, reason: 'ORG_HOURLY_LIMIT_EXCEEDED', retryAfterMs: 30000 };
      }
      if (smtpMin > limits.smtpMaxPerMinute) {
        return { allowed: false, reason: 'SMTP_MINUTE_LIMIT_EXCEEDED', retryAfterMs: 10000 };
      }
      if (domMin > limits.domainMaxPerMinute) {
        return { allowed: false, reason: 'DOMAIN_MINUTE_LIMIT_EXCEEDED', retryAfterMs: 15000 };
      }
      return { allowed: true, limits };
    } catch (err) {
      this.logger.warn(`Rate limiter check skipped (${err?.code || 'redis_unavailable'}).`);
      return { allowed: true, limits };
    }
  }
}
