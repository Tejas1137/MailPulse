'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  cancelImportJob,
  confirmImportJob,
  getImportErrors,
  getImportJobById,
  listImportJobs,
  previewImportJob,
  uploadImportFile,
  validateImportJob,
} from '@/services/api/importsService';
import { AUDIENCE_QUERY_KEYS } from './useAudience';

export const IMPORT_QUERY_KEYS = {
  all: ['imports'],
  lists: () => ['imports', 'list'],
  list: (filters) => ['imports', 'list', filters],
  detail: (importId) => ['imports', 'detail', importId],
  errors: (importId, filters) => ['imports', 'errors', importId, filters],
};

const ACTIVE_STATUSES = new Set(['QUEUED', 'PROCESSING']);

export function useImportJobsList(filters = {}, options = {}) {
  return useQuery({
    queryKey: IMPORT_QUERY_KEYS.list(filters),
    queryFn: () => listImportJobs(filters),
    placeholderData: (prev) => prev,
    ...options,
  });
}

export function useImportJobDetail(importId, options = {}) {
  return useQuery({
    queryKey: IMPORT_QUERY_KEYS.detail(importId),
    queryFn: () => getImportJobById(importId),
    enabled: Boolean(importId),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status && ACTIVE_STATUSES.has(status) ? 1500 : false;
    },
    ...options,
  });
}

export function useImportErrors(
  importId,
  { page = 1, limit = 50, errorCode, search } = {},
  options = {},
) {
  return useQuery({
    queryKey: IMPORT_QUERY_KEYS.errors(importId, { page, limit, errorCode: errorCode || 'ALL', search: search || '' }),
    queryFn: () => getImportErrors(importId, { page, limit, errorCode, search }),
    enabled: Boolean(importId),
    ...options,
  });
}

export function useUploadImportFile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: uploadImportFile,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: IMPORT_QUERY_KEYS.lists() });
    },
  });
}

export function usePreviewImportJob() {
  return useMutation({
    mutationFn: (importId) => previewImportJob(importId),
  });
}

export function useValidateImportJob() {
  return useMutation({
    mutationFn: ({ importId, columnMapping, config }) =>
      validateImportJob(importId, { columnMapping, config }),
  });
}

export function useConfirmImportJob() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ importId, columnMapping, config }) =>
      confirmImportJob(importId, { columnMapping, config }),
    onSuccess: (updated, vars) => {
      if (vars?.importId && updated) {
        queryClient.setQueryData(IMPORT_QUERY_KEYS.detail(vars.importId), updated);
      }
      queryClient.invalidateQueries({ queryKey: IMPORT_QUERY_KEYS.lists() });
    },
  });
}

export function useCancelImportJob() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (importId) => cancelImportJob(importId),
    onSuccess: (updated, importId) => {
      if (importId && updated) {
        queryClient.setQueryData(IMPORT_QUERY_KEYS.detail(importId), updated);
      }
      queryClient.invalidateQueries({ queryKey: IMPORT_QUERY_KEYS.lists() });
    },
  });
}

export function useInvalidateAudienceCaches() {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.contacts });
    queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.lists });
    queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.tags });
    queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.customFields });
    queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.overview });
    queryClient.invalidateQueries({ queryKey: IMPORT_QUERY_KEYS.lists() });
  };
}
