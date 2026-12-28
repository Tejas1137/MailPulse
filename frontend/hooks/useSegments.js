'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createSegment,
  deleteSegment,
  duplicateSegment,
  getSegmentById,
  getSegmentContacts,
  getSegmentCount,
  getSegmentFields,
  listSegments,
  previewSegment,
  updateSegment,
} from '@/services/api/segmentService';

export const SEGMENT_QUERY_KEYS = {
  all: ['segments'],
  fields: ['segments', 'fields'],
  list: (filters) => ['segments', 'list', filters],
  detail: (segmentId) => ['segments', 'detail', segmentId],
  count: (segmentId) => ['segments', 'count', segmentId],
  contacts: (segmentId, filters) => ['segments', 'contacts', segmentId, filters],
};

export function useSegmentFields(options = {}) {
  return useQuery({
    queryKey: SEGMENT_QUERY_KEYS.fields,
    queryFn: getSegmentFields,
    staleTime: 30000,
    ...options,
  });
}

export function useSegments(filters = {}, options = {}) {
  return useQuery({
    queryKey: SEGMENT_QUERY_KEYS.list(filters),
    queryFn: () => listSegments(filters),
    placeholderData: (prev) => prev,
    ...options,
  });
}

export function useSegmentDetail(segmentId, options = {}) {
  return useQuery({
    queryKey: SEGMENT_QUERY_KEYS.detail(segmentId),
    queryFn: () => getSegmentById(segmentId),
    enabled: Boolean(segmentId),
    ...options,
  });
}

export function useSegmentContacts(segmentId, filters = {}, options = {}) {
  return useQuery({
    queryKey: SEGMENT_QUERY_KEYS.contacts(segmentId, filters),
    queryFn: () => getSegmentContacts(segmentId, filters),
    enabled: Boolean(segmentId),
    placeholderData: (prev) => prev,
    ...options,
  });
}

export function useCreateSegment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createSegment,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: SEGMENT_QUERY_KEYS.all });
    },
  });
}

export function useUpdateSegment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ segmentId, payload }) => updateSegment(segmentId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: SEGMENT_QUERY_KEYS.all });
    },
  });
}

export function useDuplicateSegment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: duplicateSegment,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: SEGMENT_QUERY_KEYS.all });
    },
  });
}

export function useDeleteSegment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteSegment,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: SEGMENT_QUERY_KEYS.all });
    },
  });
}

export function usePreviewSegment() {
  return useMutation({
    mutationFn: previewSegment,
  });
}

export function useRefreshSegmentCount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: getSegmentCount,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: SEGMENT_QUERY_KEYS.all });
    },
  });
}
