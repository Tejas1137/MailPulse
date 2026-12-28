export function getRedisConnectionOptions(overrides = {}) {
  const options = {
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT, 10) || 6379,
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    lazyConnect: true,
    retryStrategy: (times) => {
      // Capped exponential backoff so BullMQ workers and rate limiters recover
      // automatically after temporary Redis restarts instead of dying permanently.
      return Math.min(times * 500, 15000);
    },
    ...overrides,
  };

  if (process.env.REDIS_PASSWORD) {
    options.password = process.env.REDIS_PASSWORD;
  }

  return options;
}
