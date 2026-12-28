'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  archiveLandingPage,
  createLandingPage,
  duplicateLandingPage,
  getLandingPageAnalytics,
  getLandingPageById,
  listLandingPages,
  publishLandingPage,
  unpublishLandingPage,
  updateLandingPage,
} from '@/services/api/landingPageService';

export const LP_QUERY_KEYS = {
  all: ['landing-pages'],
  list: (filters) => ['landing-pages', 'list', filters],
  detail: (id) => ['landing-pages', 'detail', id],
  analytics: (id, filters) => ['landing-pages', 'analytics', id, filters],
};

export function useLandingPages(filters = {}, options = {}) {
  return useQuery({
    queryKey: LP_QUERY_KEYS.list(filters),
    queryFn: () => listLandingPages(filters),
    placeholderData: (prev) => prev,
    ...options,
  });
}

export function useLandingPageDetail(id, options = {}) {
  return useQuery({
    queryKey: LP_QUERY_KEYS.detail(id),
    queryFn: () => getLandingPageById(id),
    enabled: Boolean(id),
    ...options,
  });
}

export function useLandingPageAnalytics(id, filters = {}, options = {}) {
  return useQuery({
    queryKey: LP_QUERY_KEYS.analytics(id, filters),
    queryFn: () => getLandingPageAnalytics(id, filters),
    enabled: Boolean(id),
    ...options,
  });
}

export function useCreateLandingPage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: createLandingPage,
    onSuccess: () => qc.invalidateQueries({ queryKey: LP_QUERY_KEYS.all }),
  });
}

export function useUpdateLandingPage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }) => updateLandingPage(id, payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: LP_QUERY_KEYS.all }),
  });
}

export function useDuplicateLandingPage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: duplicateLandingPage,
    onSuccess: () => qc.invalidateQueries({ queryKey: LP_QUERY_KEYS.all }),
  });
}

export function usePublishLandingPage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: publishLandingPage,
    onSuccess: () => qc.invalidateQueries({ queryKey: LP_QUERY_KEYS.all }),
  });
}

export function useUnpublishLandingPage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: unpublishLandingPage,
    onSuccess: () => qc.invalidateQueries({ queryKey: LP_QUERY_KEYS.all }),
  });
}

export function useArchiveLandingPage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: archiveLandingPage,
    onSuccess: () => qc.invalidateQueries({ queryKey: LP_QUERY_KEYS.all }),
  });
}
