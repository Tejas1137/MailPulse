'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  archiveForm,
  createForm,
  deleteForm,
  duplicateForm,
  getFormById,
  getFormsMetadata,
  getFormSubmissionsSummary,
  listForms,
  listFormSubmissions,
  pauseForm,
  publishForm,
  updateForm,
  validateForm,
} from '@/services/api/formService';

export const FORM_QUERY_KEYS = {
  all: ['forms'],
  metadata: ['forms', 'metadata'],
  list: (filters) => ['forms', 'list', filters],
  detail: (formId) => ['forms', 'detail', formId],
  submissions: (formId, filters) => ['forms', 'submissions', formId, filters],
  submissionsSummary: (formId) => ['forms', 'submissions-summary', formId],
};

export function useFormsMetadata(options = {}) {
  return useQuery({
    queryKey: FORM_QUERY_KEYS.metadata,
    queryFn: getFormsMetadata,
    staleTime: 30000,
    ...options,
  });
}

export function useForms(filters = {}, options = {}) {
  return useQuery({
    queryKey: FORM_QUERY_KEYS.list(filters),
    queryFn: () => listForms(filters),
    placeholderData: (prev) => prev,
    ...options,
  });
}

export function useFormDetail(formId, options = {}) {
  return useQuery({
    queryKey: FORM_QUERY_KEYS.detail(formId),
    queryFn: () => getFormById(formId),
    enabled: Boolean(formId),
    ...options,
  });
}

export function useFormSubmissionsSummary(formId, options = {}) {
  return useQuery({
    queryKey: FORM_QUERY_KEYS.submissionsSummary(formId),
    queryFn: () => getFormSubmissionsSummary(formId),
    enabled: Boolean(formId),
    ...options,
  });
}

export function useFormSubmissions(formId, filters = {}, options = {}) {
  return useQuery({
    queryKey: FORM_QUERY_KEYS.submissions(formId, filters),
    queryFn: () => listFormSubmissions(formId, filters),
    enabled: Boolean(formId),
    placeholderData: (prev) => prev,
    ...options,
  });
}

export function useCreateForm() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: createForm,
    onSuccess: () => qc.invalidateQueries({ queryKey: FORM_QUERY_KEYS.all }),
  });
}

export function useUpdateForm() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ formId, payload }) => updateForm(formId, payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: FORM_QUERY_KEYS.all }),
  });
}

export function useDuplicateForm() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: duplicateForm,
    onSuccess: () => qc.invalidateQueries({ queryKey: FORM_QUERY_KEYS.all }),
  });
}

export function useValidateForm() {
  return useMutation({ mutationFn: validateForm });
}

export function usePublishForm() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: publishForm,
    onSuccess: () => qc.invalidateQueries({ queryKey: FORM_QUERY_KEYS.all }),
  });
}

export function usePauseForm() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: pauseForm,
    onSuccess: () => qc.invalidateQueries({ queryKey: FORM_QUERY_KEYS.all }),
  });
}

export function useArchiveForm() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: archiveForm,
    onSuccess: () => qc.invalidateQueries({ queryKey: FORM_QUERY_KEYS.all }),
  });
}

export function useDeleteForm() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: deleteForm,
    onSuccess: () => qc.invalidateQueries({ queryKey: FORM_QUERY_KEYS.all }),
  });
}
