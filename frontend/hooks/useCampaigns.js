'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  cancelCampaign,
  createCampaign,
  deleteCampaign,
  duplicateCampaign,
  getAdminCampaignQueues,
  getAdminSmtpStatus,
  getCampaignActivity,
  getCampaignAnalytics,
  getCampaignById,
  getCampaignRecipients,
  getCampaignSendingStatus,
  getContactActivity,
  getReportsCampaigns,
  getReportsOverview,
  listCampaigns,
  pauseCampaign,
  previewCampaignRecipients,
  queueCampaign,
  resumeCampaign,
  scheduleCampaign,
  updateCampaign,
  validateCampaign,
} from '@/services/api/campaignService';

export const CAMPAIGN_QUERY_KEYS = {
  all: ['campaigns'],
  list: (filters) => ['campaigns', 'list', filters],
  detail: (campaignId) => ['campaigns', 'detail', campaignId],
  recipients: (campaignId, filters) => ['campaigns', 'recipients', campaignId, filters],
  sendingStatus: (campaignId) => ['campaigns', 'sending-status', campaignId],
  adminSmtp: ['admin', 'smtp-status'],
  adminQueues: ['admin', 'campaign-queues'],
};

export function useCampaigns(filters = {}, options = {}) {
  return useQuery({
    queryKey: CAMPAIGN_QUERY_KEYS.list(filters),
    queryFn: () => listCampaigns(filters),
    placeholderData: (prev) => prev,
    ...options,
  });
}

export function useCampaignDetail(campaignId, options = {}) {
  return useQuery({
    queryKey: CAMPAIGN_QUERY_KEYS.detail(campaignId),
    queryFn: () => getCampaignById(campaignId),
    enabled: Boolean(campaignId),
    ...options,
  });
}

export function useCampaignRecipients(campaignId, filters = {}, options = {}) {
  return useQuery({
    queryKey: CAMPAIGN_QUERY_KEYS.recipients(campaignId, filters),
    queryFn: () => getCampaignRecipients(campaignId, filters),
    enabled: Boolean(campaignId),
    placeholderData: (prev) => prev,
    ...options,
  });
}

export function useCreateCampaign() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createCampaign,
    onSuccess: (created) => {
      if (created?.id) {
        queryClient.setQueryData(CAMPAIGN_QUERY_KEYS.detail(created.id), created);
      }
      queryClient.invalidateQueries({ queryKey: CAMPAIGN_QUERY_KEYS.all });
    },
  });
}

export function useUpdateCampaign() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ campaignId, payload }) => updateCampaign(campaignId, payload),
    onSuccess: (updated) => {
      if (updated?.id) {
        queryClient.setQueryData(CAMPAIGN_QUERY_KEYS.detail(updated.id), updated);
      }
      queryClient.invalidateQueries({ queryKey: CAMPAIGN_QUERY_KEYS.all });
    },
  });
}

export function useDuplicateCampaign() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: duplicateCampaign,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: CAMPAIGN_QUERY_KEYS.all });
    },
  });
}

export function useDeleteCampaign() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteCampaign,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: CAMPAIGN_QUERY_KEYS.all });
    },
  });
}

export function usePreviewCampaignRecipients() {
  return useMutation({
    mutationFn: ({ campaignId, payload }) => previewCampaignRecipients(campaignId, payload),
  });
}

export function useValidateCampaign() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ campaignId, markReady, expectedVersion }) =>
      validateCampaign(campaignId, { markReady, expectedVersion }),
    onSuccess: (result) => {
      if (result?.campaign?.id) {
        queryClient.setQueryData(CAMPAIGN_QUERY_KEYS.detail(result.campaign.id), result.campaign);
      }
      queryClient.invalidateQueries({ queryKey: CAMPAIGN_QUERY_KEYS.all });
    },
  });
}

export function useCampaignSendingStatus(campaignId, options = {}) {
  return useQuery({
    queryKey: CAMPAIGN_QUERY_KEYS.sendingStatus(campaignId),
    queryFn: () => getCampaignSendingStatus(campaignId),
    enabled: Boolean(campaignId),
    refetchInterval: (query) => {
      const status = query.state.data?.campaign?.status;
      return status === 'QUEUED' || status === 'SENDING' ? 3000 : false;
    },
    ...options,
  });
}

export function useQueueCampaign() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ campaignId, expectedVersion }) =>
      queueCampaign(campaignId, { expectedVersion }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: CAMPAIGN_QUERY_KEYS.all });
    },
  });
}

export function useScheduleCampaign() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ campaignId, scheduledAt, timezone, expectedVersion }) =>
      scheduleCampaign(campaignId, { scheduledAt, timezone, expectedVersion }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: CAMPAIGN_QUERY_KEYS.all });
    },
  });
}

export function usePauseCampaign() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: pauseCampaign,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: CAMPAIGN_QUERY_KEYS.all });
    },
  });
}

export function useResumeCampaign() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: resumeCampaign,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: CAMPAIGN_QUERY_KEYS.all });
    },
  });
}

export function useCancelCampaign() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: cancelCampaign,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: CAMPAIGN_QUERY_KEYS.all });
    },
  });
}

export function useAdminSmtpStatus(options = {}) {
  return useQuery({
    queryKey: CAMPAIGN_QUERY_KEYS.adminSmtp,
    queryFn: getAdminSmtpStatus,
    staleTime: 30000,
    ...options,
  });
}

export function useAdminCampaignQueues(options = {}) {
  return useQuery({
    queryKey: CAMPAIGN_QUERY_KEYS.adminQueues,
    queryFn: getAdminCampaignQueues,
    refetchInterval: 10000,
    ...options,
  });
}

export function useCampaignAnalytics(campaignId, filters = {}, options = {}) {
  return useQuery({
    queryKey: ['campaigns', 'analytics', campaignId, filters],
    queryFn: () => getCampaignAnalytics(campaignId, filters),
    enabled: Boolean(campaignId),
    ...options,
  });
}

export function useCampaignActivity(campaignId, filters = {}, options = {}) {
  return useQuery({
    queryKey: ['campaigns', 'activity', campaignId, filters],
    queryFn: () => getCampaignActivity(campaignId, filters),
    enabled: Boolean(campaignId),
    placeholderData: (prev) => prev,
    ...options,
  });
}

export function useContactActivity(contactId, filters = {}, options = {}) {
  return useQuery({
    queryKey: ['contacts', 'activity', contactId, filters],
    queryFn: () => getContactActivity(contactId, filters),
    enabled: Boolean(contactId),
    ...options,
  });
}

export function useReportsOverview(filters = {}, options = {}) {
  return useQuery({
    queryKey: ['reports', 'overview', filters],
    queryFn: () => getReportsOverview(filters),
    ...options,
  });
}

export function useReportsCampaigns(filters = {}, options = {}) {
  return useQuery({
    queryKey: ['reports', 'campaigns', filters],
    queryFn: () => getReportsCampaigns(filters),
    placeholderData: (prev) => prev,
    ...options,
  });
}
