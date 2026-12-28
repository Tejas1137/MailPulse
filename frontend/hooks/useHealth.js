'use client';

import { useQuery } from '@tanstack/react-query';
import { healthService } from '@/services/api/healthService';

export const HEALTH_QUERY_KEYS = {
  backend: ['health', 'backend'],
  database: ['health', 'database'],
  redis: ['health', 'redis'],
};

const commonQueryOptions = {
  refetchInterval: 30000,
  retry: false,
  staleTime: 10000,
};

export function useBackendHealth() {
  return useQuery({
    queryKey: HEALTH_QUERY_KEYS.backend,
    queryFn: healthService.checkBackend,
    ...commonQueryOptions,
  });
}

export function useDatabaseHealth() {
  return useQuery({
    queryKey: HEALTH_QUERY_KEYS.database,
    queryFn: healthService.checkDatabase,
    ...commonQueryOptions,
  });
}

export function useRedisHealth() {
  return useQuery({
    queryKey: HEALTH_QUERY_KEYS.redis,
    queryFn: healthService.checkRedis,
    ...commonQueryOptions,
  });
}
