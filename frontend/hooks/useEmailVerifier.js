'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  checkSingleEmail,
  createVerificationBatch,
  createVerificationBatchFromFile,
  getVerificationBatchById,
  getVerificationResultById,
  getVerifierStats,
  getVerifierStatus,
  listVerificationBatches,
  listVerificationResults,
  previewVerificationBatchFile,
} from '@/services/api/emailVerifierService';
import { AUDIENCE_QUERY_KEYS } from './useAudience';

export const VERIFIER_QUERY_KEYS = {
  status: ['email-verifier', 'status'],
  stats: ['email-verifier', 'stats'],
  batches: ['email-verifier', 'batches'],
  batchesList: (filters) => ['email-verifier', 'batches', 'list', filters],
  batchDetail: (batchId) => ['email-verifier', 'batches', 'detail', batchId],
  results: ['email-verifier', 'results'],
  resultsList: (filters) => ['email-verifier', 'results', 'list', filters],
  resultDetail: (id) => ['email-verifier', 'results', 'detail', id],
};

export function useVerifierStatus(options = {}) {
  return useQuery({
    queryKey: VERIFIER_QUERY_KEYS.status,
    queryFn: getVerifierStatus,
    staleTime: 60000,
    ...options,
  });
}

export function useVerifierStats(options = {}) {
  return useQuery({
    queryKey: VERIFIER_QUERY_KEYS.stats,
    queryFn: getVerifierStats,
    ...options,
  });
}

export function useVerificationBatches(filters = {}, options = {}) {
  return useQuery({
    queryKey: VERIFIER_QUERY_KEYS.batchesList(filters),
    queryFn: () => listVerificationBatches(filters),
    placeholderData: (prev) => prev,
    refetchInterval: (query) => {
      const list = query.state.data?.items || [];
      return list.some((b) => b.status === 'QUEUED' || b.status === 'PROCESSING')
        ? 2000
        : false;
    },
    ...options,
  });
}

export function useVerificationBatchDetail(batchId, options = {}) {
  return useQuery({
    queryKey: VERIFIER_QUERY_KEYS.batchDetail(batchId),
    queryFn: () => getVerificationBatchById(batchId),
    enabled: Boolean(batchId),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status === 'QUEUED' || status === 'PROCESSING' ? 1500 : false;
    },
    ...options,
  });
}

export function useVerificationResults(filters = {}, options = {}) {
  return useQuery({
    queryKey: VERIFIER_QUERY_KEYS.resultsList(filters),
    queryFn: () => listVerificationResults(filters),
    placeholderData: (prev) => prev,
    ...options,
  });
}

export function useVerificationResultDetail(id, options = {}) {
  return useQuery({
    queryKey: VERIFIER_QUERY_KEYS.resultDetail(id),
    queryFn: () => getVerificationResultById(id),
    enabled: Boolean(id),
    ...options,
  });
}

export function useCheckSingleEmail() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: checkSingleEmail,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: VERIFIER_QUERY_KEYS.stats });
      queryClient.invalidateQueries({ queryKey: VERIFIER_QUERY_KEYS.results });
      queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.contacts });
    },
  });
}

export function useCreateVerificationBatch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createVerificationBatch,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: VERIFIER_QUERY_KEYS.batches });
      queryClient.invalidateQueries({ queryKey: VERIFIER_QUERY_KEYS.stats });
    },
  });
}

export function usePreviewVerificationBatchFile() {
  return useMutation({
    mutationFn: previewVerificationBatchFile,
  });
}

export function useCreateVerificationBatchFromFile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createVerificationBatchFromFile,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: VERIFIER_QUERY_KEYS.batches });
      queryClient.invalidateQueries({ queryKey: VERIFIER_QUERY_KEYS.stats });
    },
  });
}
