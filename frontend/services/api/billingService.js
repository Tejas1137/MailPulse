import axiosInstance from './axiosInstance';
import { API_ENDPOINTS } from './apiEndpoints';

function unwrap(response) {
  return response?.data?.data ?? response?.data ?? response;
}

export async function fetchPlans() {
  const res = await axiosInstance.get(API_ENDPOINTS.BILLING.PLANS);
  return unwrap(res);
}

export async function fetchSubscription() {
  const res = await axiosInstance.get(API_ENDPOINTS.BILLING.SUBSCRIPTION);
  return unwrap(res);
}

export async function updateBillingProfile(payload) {
  const res = await axiosInstance.patch(API_ENDPOINTS.BILLING.PROFILE, payload);
  return unwrap(res);
}

export async function initDevSubscription(payload) {
  const res = await axiosInstance.post(API_ENDPOINTS.BILLING.DEV_INIT, payload);
  return unwrap(res);
}

export async function requestPlanUpgrade(payload) {
  const res = await axiosInstance.post(API_ENDPOINTS.BILLING.UPGRADE, payload);
  return unwrap(res);
}

export async function requestPlanDowngrade(payload) {
  const res = await axiosInstance.post(API_ENDPOINTS.BILLING.DOWNGRADE, payload);
  return unwrap(res);
}

export async function cancelSubscription(payload) {
  const res = await axiosInstance.post(API_ENDPOINTS.BILLING.CANCEL, payload);
  return unwrap(res);
}

export async function reactivateSubscription() {
  const res = await axiosInstance.post(API_ENDPOINTS.BILLING.REACTIVATE);
  return unwrap(res);
}

export async function fetchUsageOverview() {
  const res = await axiosInstance.get(API_ENDPOINTS.BILLING.USAGE);
  return unwrap(res);
}

export async function fetchUsageHistory(params = {}) {
  const res = await axiosInstance.get(API_ENDPOINTS.BILLING.USAGE_HISTORY, { params });
  return unwrap(res);
}

export async function fetchInvoices(params = {}) {
  const res = await axiosInstance.get(API_ENDPOINTS.BILLING.INVOICES, { params });
  return unwrap(res);
}

export async function fetchInvoiceDetail(invoiceId) {
  const res = await axiosInstance.get(API_ENDPOINTS.BILLING.INVOICE_DETAIL(invoiceId));
  return unwrap(res);
}
