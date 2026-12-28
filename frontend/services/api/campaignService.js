import axiosInstance from './axiosInstance';
import { API_ENDPOINTS } from './apiEndpoints';

export async function listCampaigns({ page = 1, limit = 20, search, status } = {}) {
  const params = { page, limit };
  if (typeof search === 'string' && search.trim()) params.search = search.trim();
  if (status && status !== 'ALL') params.status = status;

  const response = await axiosInstance.get(API_ENDPOINTS.CAMPAIGNS.LIST, { params });
  return (
    response.data?.data || {
      items: [],
      pagination: { page: 1, limit, total: 0, totalPages: 0 },
    }
  );
}

export async function getCampaignById(campaignId) {
  const response = await axiosInstance.get(API_ENDPOINTS.CAMPAIGNS.DETAIL(campaignId));
  return response.data?.data;
}

export async function createCampaign(payload) {
  const response = await axiosInstance.post(API_ENDPOINTS.CAMPAIGNS.CREATE, payload);
  return response.data?.data;
}

export async function updateCampaign(campaignId, payload) {
  const response = await axiosInstance.patch(API_ENDPOINTS.CAMPAIGNS.UPDATE(campaignId), payload);
  return response.data?.data;
}

export async function duplicateCampaign(campaignId) {
  const response = await axiosInstance.post(API_ENDPOINTS.CAMPAIGNS.DUPLICATE(campaignId));
  return response.data?.data;
}

export async function deleteCampaign(campaignId) {
  const response = await axiosInstance.delete(API_ENDPOINTS.CAMPAIGNS.DELETE(campaignId));
  return response.data?.data;
}

export async function previewCampaignRecipients(campaignId, payload = {}) {
  const response = await axiosInstance.post(
    API_ENDPOINTS.CAMPAIGNS.PREVIEW_RECIPIENTS(campaignId),
    payload,
  );
  return response.data?.data;
}

export async function getCampaignRecipients(
  campaignId,
  { page = 1, limit = 20, search, bucket = 'ALL' } = {},
) {
  const params = { page, limit, bucket };
  if (typeof search === 'string' && search.trim()) params.search = search.trim();
  const response = await axiosInstance.get(API_ENDPOINTS.CAMPAIGNS.RECIPIENTS(campaignId), {
    params,
  });
  return response.data?.data;
}

export async function validateCampaign(campaignId, { markReady = false, expectedVersion } = {}) {
  const payload = { markReady: Boolean(markReady) };
  if (expectedVersion !== undefined) payload.expectedVersion = expectedVersion;
  const response = await axiosInstance.post(API_ENDPOINTS.CAMPAIGNS.VALIDATE(campaignId), payload);
  return response.data?.data;
}

export async function queueCampaign(campaignId, { expectedVersion } = {}) {
  const payload = expectedVersion !== undefined ? { expectedVersion } : {};
  const response = await axiosInstance.post(API_ENDPOINTS.CAMPAIGNS.QUEUE(campaignId), payload);
  return response.data?.data;
}

export async function scheduleCampaign(campaignId, { scheduledAt, timezone, expectedVersion }) {
  const payload = { scheduledAt, timezone };
  if (expectedVersion !== undefined) payload.expectedVersion = expectedVersion;
  const response = await axiosInstance.post(API_ENDPOINTS.CAMPAIGNS.SCHEDULE(campaignId), payload);
  return response.data?.data;
}

export async function pauseCampaign(campaignId) {
  const response = await axiosInstance.post(API_ENDPOINTS.CAMPAIGNS.PAUSE(campaignId));
  return response.data?.data;
}

export async function resumeCampaign(campaignId) {
  const response = await axiosInstance.post(API_ENDPOINTS.CAMPAIGNS.RESUME(campaignId));
  return response.data?.data;
}

export async function cancelCampaign(campaignId) {
  const response = await axiosInstance.post(API_ENDPOINTS.CAMPAIGNS.CANCEL(campaignId));
  return response.data?.data;
}

export async function getCampaignSendingStatus(campaignId) {
  const response = await axiosInstance.get(API_ENDPOINTS.CAMPAIGNS.SENDING_STATUS(campaignId));
  return response.data?.data;
}

export async function getAdminSmtpStatus() {
  const response = await axiosInstance.get(API_ENDPOINTS.ADMIN.SMTP_STATUS);
  return response.data?.data;
}

export async function getAdminCampaignQueues() {
  const response = await axiosInstance.get(API_ENDPOINTS.ADMIN.CAMPAIGN_QUEUES);
  return response.data?.data;
}

export async function previewPublicUnsubscribe(token) {
  const response = await axiosInstance.get(API_ENDPOINTS.PUBLIC.UNSUBSCRIBE(token));
  return response.data?.data;
}

export async function confirmPublicUnsubscribe(token) {
  const response = await axiosInstance.post(API_ENDPOINTS.PUBLIC.UNSUBSCRIBE(token));
  return response.data?.data;
}

export async function getCampaignAnalytics(campaignId, { startDate, endDate } = {}) {
  const params = {};
  if (startDate) params.startDate = startDate;
  if (endDate) params.endDate = endDate;
  const response = await axiosInstance.get(API_ENDPOINTS.CAMPAIGNS.ANALYTICS(campaignId), { params });
  return response.data?.data;
}

export async function getCampaignActivity(
  campaignId,
  { page = 1, limit = 15, eventType, search, startDate, endDate } = {},
) {
  const params = { page, limit };
  if (eventType && eventType !== 'ALL') params.eventType = eventType;
  if (typeof search === 'string' && search.trim()) params.search = search.trim();
  if (startDate) params.startDate = startDate;
  if (endDate) params.endDate = endDate;
  const response = await axiosInstance.get(API_ENDPOINTS.CAMPAIGNS.ACTIVITY(campaignId), { params });
  return response.data?.data || { items: [], pagination: { page: 1, limit, total: 0, totalPages: 0 } };
}

export async function downloadCampaignAnalyticsCsv(campaignId, { startDate, endDate } = {}) {
  const params = {};
  if (startDate) params.startDate = startDate;
  if (endDate) params.endDate = endDate;
  const response = await axiosInstance.get(API_ENDPOINTS.CAMPAIGNS.ANALYTICS_EXPORT(campaignId), {
    params,
    responseType: 'blob',
  });
  const url = window.URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `campaign-analytics-${String(campaignId).slice(0, 8)}.csv`);
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => window.URL.revokeObjectURL(url), 1000);
}

export async function getContactActivity(contactId, { page = 1, limit = 15, eventType } = {}) {
  const params = { page, limit };
  if (eventType && eventType !== 'ALL') params.eventType = eventType;
  const response = await axiosInstance.get(API_ENDPOINTS.CONTACTS.ACTIVITY(contactId), { params });
  return response.data?.data || { items: [], pagination: { page: 1, limit, total: 0, totalPages: 0 } };
}

export async function getReportsOverview({ startDate, endDate } = {}) {
  const params = {};
  if (startDate) params.startDate = startDate;
  if (endDate) params.endDate = endDate;
  const response = await axiosInstance.get(API_ENDPOINTS.REPORTS.OVERVIEW, { params });
  return response.data?.data;
}

export async function getReportsCampaigns({ page = 1, limit = 20, status, startDate, endDate } = {}) {
  const params = { page, limit };
  if (status && status !== 'ALL') params.status = status;
  if (startDate) params.startDate = startDate;
  if (endDate) params.endDate = endDate;
  const response = await axiosInstance.get(API_ENDPOINTS.REPORTS.CAMPAIGNS, { params });
  return response.data?.data || { items: [], pagination: { page: 1, limit, total: 0, totalPages: 0 } };
}

export async function downloadReportsCsv({ type = 'campaigns', startDate, endDate } = {}) {
  const params = { type };
  if (startDate) params.startDate = startDate;
  if (endDate) params.endDate = endDate;
  const response = await axiosInstance.get(API_ENDPOINTS.REPORTS.EXPORT, {
    params,
    responseType: 'blob',
  });
  const url = window.URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `${type}-report.csv`);
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => window.URL.revokeObjectURL(url), 1000);
}

export async function listCampaignExperiments(campaignId) {
  const response = await axiosInstance.get(API_ENDPOINTS.CAMPAIGNS.EXPERIMENTS(campaignId));
  return response.data?.data || [];
}

export async function createCampaignExperiment(campaignId, payload) {
  const response = await axiosInstance.post(API_ENDPOINTS.CAMPAIGNS.EXPERIMENTS(campaignId), payload);
  return response.data?.data;
}

export async function getCampaignOptimizations(campaignId) {
  const response = await axiosInstance.get(API_ENDPOINTS.CAMPAIGNS.OPTIMIZATIONS(campaignId));
  return response.data?.data;
}

export async function validateExperiment(experimentId, { markReady = false } = {}) {
  const response = await axiosInstance.post(API_ENDPOINTS.EXPERIMENTS.VALIDATE(experimentId), {
    markReady: Boolean(markReady),
  });
  return response.data?.data;
}

export async function startExperiment(experimentId) {
  const response = await axiosInstance.post(API_ENDPOINTS.EXPERIMENTS.START(experimentId));
  return response.data?.data;
}

export async function completeExperiment(experimentId) {
  const response = await axiosInstance.post(API_ENDPOINTS.EXPERIMENTS.COMPLETE(experimentId));
  return response.data?.data;
}

export async function cancelExperiment(experimentId) {
  const response = await axiosInstance.post(API_ENDPOINTS.EXPERIMENTS.CANCEL(experimentId));
  return response.data?.data;
}

export async function getExperimentResults(experimentId) {
  const response = await axiosInstance.get(API_ENDPOINTS.EXPERIMENTS.RESULTS(experimentId));
  return response.data?.data;
}

export async function selectExperimentWinner(experimentId, payload) {
  const response = await axiosInstance.post(API_ENDPOINTS.EXPERIMENTS.SELECT_WINNER(experimentId), payload);
  return response.data?.data;
}
