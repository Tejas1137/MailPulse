import axiosInstance from './axiosInstance';
import { API_ENDPOINTS } from './apiEndpoints';

function unwrap(res) {
  return res?.data?.data ?? res?.data;
}

export async function getDeveloperMetadata() {
  return unwrap(await axiosInstance.get(API_ENDPOINTS.DEVELOPER.METADATA));
}

export async function listApiKeys() {
  return unwrap(await axiosInstance.get(API_ENDPOINTS.DEVELOPER.API_KEYS));
}

export async function createApiKey(payload) {
  return unwrap(await axiosInstance.post(API_ENDPOINTS.DEVELOPER.API_KEYS, payload));
}

export async function revokeApiKey(id) {
  return unwrap(await axiosInstance.post(API_ENDPOINTS.DEVELOPER.REVOKE_API_KEY(id)));
}

export async function listDeveloperAuditLogs(params = {}) {
  return unwrap(await axiosInstance.get(API_ENDPOINTS.DEVELOPER.AUDIT_LOGS, { params }));
}

export async function listWebhooks() {
  return unwrap(await axiosInstance.get(API_ENDPOINTS.DEVELOPER.WEBHOOKS));
}

export async function createWebhook(payload) {
  return unwrap(await axiosInstance.post(API_ENDPOINTS.DEVELOPER.WEBHOOKS, payload));
}

export async function pauseWebhook(id) {
  return unwrap(await axiosInstance.post(API_ENDPOINTS.DEVELOPER.PAUSE_WEBHOOK(id)));
}

export async function resumeWebhook(id) {
  return unwrap(await axiosInstance.post(API_ENDPOINTS.DEVELOPER.RESUME_WEBHOOK(id)));
}

export async function deleteWebhook(id) {
  return unwrap(await axiosInstance.delete(API_ENDPOINTS.DEVELOPER.WEBHOOK_DETAIL(id)));
}

export async function listWebhookDeliveries(webhookId, params = {}) {
  return unwrap(await axiosInstance.get(API_ENDPOINTS.DEVELOPER.WEBHOOK_DELIVERIES(webhookId), { params }));
}

export async function retryWebhookDelivery(deliveryId) {
  return unwrap(await axiosInstance.post(API_ENDPOINTS.DEVELOPER.RETRY_DELIVERY(deliveryId)));
}
