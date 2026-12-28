import axiosInstance from './axiosInstance';
import { API_ENDPOINTS } from './apiEndpoints';

function unwrap(res) {
  return res?.data?.data ?? res?.data;
}

export async function listLandingPages(params = {}) {
  const res = await axiosInstance.get(API_ENDPOINTS.LANDING_PAGES.LIST, { params });
  return unwrap(res);
}

export async function createLandingPage(payload) {
  const res = await axiosInstance.post(API_ENDPOINTS.LANDING_PAGES.CREATE, payload);
  return unwrap(res);
}

export async function getLandingPageById(id) {
  const res = await axiosInstance.get(API_ENDPOINTS.LANDING_PAGES.DETAIL(id));
  return unwrap(res);
}

export async function updateLandingPage(id, payload) {
  const res = await axiosInstance.patch(API_ENDPOINTS.LANDING_PAGES.UPDATE(id), payload);
  return unwrap(res);
}

export async function duplicateLandingPage(id) {
  const res = await axiosInstance.post(API_ENDPOINTS.LANDING_PAGES.DUPLICATE(id));
  return unwrap(res);
}

export async function publishLandingPage(id) {
  const res = await axiosInstance.post(API_ENDPOINTS.LANDING_PAGES.PUBLISH(id));
  return unwrap(res);
}

export async function unpublishLandingPage(id) {
  const res = await axiosInstance.post(API_ENDPOINTS.LANDING_PAGES.UNPUBLISH(id));
  return unwrap(res);
}

export async function archiveLandingPage(id) {
  const res = await axiosInstance.post(API_ENDPOINTS.LANDING_PAGES.ARCHIVE(id));
  return unwrap(res);
}

export async function getLandingPageAnalytics(id, params = {}) {
  const res = await axiosInstance.get(API_ENDPOINTS.LANDING_PAGES.ANALYTICS(id), { params });
  return unwrap(res);
}

export async function exportLandingPageAnalyticsCsv(id, params = {}) {
  const res = await axiosInstance.get(API_ENDPOINTS.LANDING_PAGES.ANALYTICS_EXPORT(id), {
    params,
    responseType: 'blob',
  });
  const url = window.URL.createObjectURL(new Blob([res.data], { type: 'text/csv;charset=utf-8;' }));
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `landing-page-analytics-${id}.csv`);
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => window.URL.revokeObjectURL(url), 1000);
}

// Public endpoints (no auth)
export async function getPublicLandingPage(slug) {
  const res = await axiosInstance.get(API_ENDPOINTS.PUBLIC.LANDING_PAGE(slug));
  return unwrap(res);
}

export async function recordPublicLandingPageView(slug) {
  const res = await axiosInstance.post(API_ENDPOINTS.PUBLIC.LANDING_PAGE_VIEW(slug));
  return unwrap(res);
}

export async function confirmPublicOptIn(token) {
  const res = await axiosInstance.post(API_ENDPOINTS.PUBLIC.OPT_IN_CONFIRM, { token });
  return unwrap(res);
}
