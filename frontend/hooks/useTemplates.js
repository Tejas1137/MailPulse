'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  compileTemplate,
  createTemplate,
  deleteTemplate,
  deleteTemplateAsset,
  duplicateTemplate,
  getTemplateById,
  listTemplateAssets,
  listTemplates,
  updateTemplate,
  uploadTemplateAsset,
} from '@/services/api/templateService';

export const TEMPLATE_QUERY_KEYS = {
  all: ['templates'],
  lists: () => [...TEMPLATE_QUERY_KEYS.all, 'list'],
  list: (filters) => [...TEMPLATE_QUERY_KEYS.lists(), filters],
  details: () => [...TEMPLATE_QUERY_KEYS.all, 'detail'],
  detail: (templateId) => [...TEMPLATE_QUERY_KEYS.details(), templateId],
};

export function useTemplatesList(filters = {}, options = {}) {
  const { page = 1, limit = 12, search, status, isStarter } = filters;

  return useQuery({
    queryKey: TEMPLATE_QUERY_KEYS.list({ page, limit, search: search || '', status: status || 'ALL', isStarter }),
    queryFn: () =>
      listTemplates({
        page,
        limit,
        search,
        status: status && status !== 'ALL' ? status : undefined,
        isStarter,
      }),
    placeholderData: (previousData) => previousData,
    ...options,
  });
}

export function useTemplateDetail(templateId, options = {}) {
  return useQuery({
    queryKey: TEMPLATE_QUERY_KEYS.detail(templateId),
    queryFn: () => getTemplateById(templateId),
    enabled: Boolean(templateId),
    ...options,
  });
}

export function useCreateTemplate() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload) => createTemplate(payload),
    onSuccess: (created) => {
      if (created?.id) {
        queryClient.setQueryData(TEMPLATE_QUERY_KEYS.detail(created.id), created);
      }
      queryClient.invalidateQueries({ queryKey: TEMPLATE_QUERY_KEYS.lists() });
    },
  });
}

export function useUpdateTemplate() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ templateId, payload }) => updateTemplate(templateId, payload),
    onSuccess: (updated, variables) => {
      const id = updated?.id || variables?.templateId;
      if (id && updated) {
        queryClient.setQueryData(TEMPLATE_QUERY_KEYS.detail(id), updated);
      }
      queryClient.invalidateQueries({ queryKey: TEMPLATE_QUERY_KEYS.lists() });
    },
  });
}

export function useDuplicateTemplate() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (templateId) => duplicateTemplate(templateId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: TEMPLATE_QUERY_KEYS.lists() });
    },
  });
}

export function useDeleteTemplate() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (templateId) => deleteTemplate(templateId),
    onSuccess: (_data, templateId) => {
      queryClient.removeQueries({ queryKey: TEMPLATE_QUERY_KEYS.detail(templateId) });
      queryClient.invalidateQueries({ queryKey: TEMPLATE_QUERY_KEYS.lists() });
    },
  });
}

export function useCompileTemplate() {
  return useMutation({
    mutationFn: ({ templateId, payload }) => compileTemplate(templateId, payload),
  });
}

export const ASSET_QUERY_KEYS = {
  all: ['template-assets'],
  lists: () => [...ASSET_QUERY_KEYS.all, 'list'],
  list: (filters) => [...ASSET_QUERY_KEYS.lists(), filters],
};

export function useTemplateAssetsList(filters = {}, options = {}) {
  const { page = 1, limit = 12, search, mimeType } = filters;

  return useQuery({
    queryKey: ASSET_QUERY_KEYS.list({ page, limit, search: search || '', mimeType: mimeType || 'ALL' }),
    queryFn: () =>
      listTemplateAssets({
        page,
        limit,
        search,
        mimeType: mimeType && mimeType !== 'ALL' ? mimeType : undefined,
      }),
    placeholderData: (previousData) => previousData,
    ...options,
  });
}

export function useUploadTemplateAsset() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input) => {
      if (input && typeof input === 'object' && 'file' in input) {
        return uploadTemplateAsset(input.file, {
          altText: input.altText,
          onUploadProgress: input.onUploadProgress,
        });
      }
      return uploadTemplateAsset(input);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ASSET_QUERY_KEYS.lists() });
    },
  });
}

export function useDeleteTemplateAsset() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (assetId) => deleteTemplateAsset(assetId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ASSET_QUERY_KEYS.lists() });
    },
  });
}
