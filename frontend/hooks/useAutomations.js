'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  cancelAutomation,
  createAutomation,
  getAutomationById,
  getAutomationExecutionById,
  getAutomationMetadata,
  getAutomationSummary,
  listAutomationExecutions,
  listAutomations,
  pauseAutomation,
  publishAutomation,
  resumeAutomation,
  retryAutomationExecution,
  updateAutomation,
  validateAutomation,
} from '@/services/api/automationService';

export const AUTOMATION_QUERY_KEYS = {
  all: ['automations'],
  summary: ['automations', 'summary'],
  metadata: ['automations', 'metadata'],
  list: (filters) => ['automations', 'list', filters],
  detail: (workflowId) => ['automations', 'detail', workflowId],
  executions: (workflowId, filters) => ['automations', 'executions', workflowId || 'all', filters],
  executionDetail: (executionId) => ['automations', 'execution-detail', executionId],
};

export function useAutomationSummary(options = {}) {
  return useQuery({
    queryKey: AUTOMATION_QUERY_KEYS.summary,
    queryFn: getAutomationSummary,
    ...options,
  });
}

export function useAutomationMetadata(options = {}) {
  return useQuery({
    queryKey: AUTOMATION_QUERY_KEYS.metadata,
    queryFn: getAutomationMetadata,
    staleTime: 30000,
    ...options,
  });
}

export function useAutomations(filters = {}, options = {}) {
  return useQuery({
    queryKey: AUTOMATION_QUERY_KEYS.list(filters),
    queryFn: () => listAutomations(filters),
    placeholderData: (prev) => prev,
    ...options,
  });
}

export function useAutomationDetail(workflowId, options = {}) {
  return useQuery({
    queryKey: AUTOMATION_QUERY_KEYS.detail(workflowId),
    queryFn: () => getAutomationById(workflowId),
    enabled: Boolean(workflowId),
    ...options,
  });
}

export function useAutomationExecutions(workflowId, filters = {}, options = {}) {
  return useQuery({
    queryKey: AUTOMATION_QUERY_KEYS.executions(workflowId, filters),
    queryFn: () => listAutomationExecutions(workflowId, filters),
    placeholderData: (prev) => prev,
    ...options,
  });
}

export function useAutomationExecutionDetail(executionId, options = {}) {
  return useQuery({
    queryKey: AUTOMATION_QUERY_KEYS.executionDetail(executionId),
    queryFn: () => getAutomationExecutionById(executionId),
    enabled: Boolean(executionId),
    ...options,
  });
}

export function useCreateAutomation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: createAutomation,
    onSuccess: () => qc.invalidateQueries({ queryKey: AUTOMATION_QUERY_KEYS.all }),
  });
}

export function useUpdateAutomation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ workflowId, payload }) => updateAutomation(workflowId, payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: AUTOMATION_QUERY_KEYS.all }),
  });
}

export function useValidateAutomation() {
  return useMutation({
    mutationFn: validateAutomation,
  });
}

export function usePublishAutomation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: publishAutomation,
    onSuccess: () => qc.invalidateQueries({ queryKey: AUTOMATION_QUERY_KEYS.all }),
  });
}

export function usePauseAutomation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: pauseAutomation,
    onSuccess: () => qc.invalidateQueries({ queryKey: AUTOMATION_QUERY_KEYS.all }),
  });
}

export function useResumeAutomation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: resumeAutomation,
    onSuccess: () => qc.invalidateQueries({ queryKey: AUTOMATION_QUERY_KEYS.all }),
  });
}

export function useCancelAutomation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: cancelAutomation,
    onSuccess: () => qc.invalidateQueries({ queryKey: AUTOMATION_QUERY_KEYS.all }),
  });
}

export function useRetryAutomationExecution() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: retryAutomationExecution,
    onSuccess: () => qc.invalidateQueries({ queryKey: AUTOMATION_QUERY_KEYS.all }),
  });
}
