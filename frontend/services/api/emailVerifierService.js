import axiosInstance from './axiosInstance';
import { API_ENDPOINTS } from './apiEndpoints';

export async function getVerifierStatus() {
  const response = await axiosInstance.get(API_ENDPOINTS.EMAIL_VERIFIER.STATUS);
  return response.data?.data;
}

export async function getVerifierStats() {
  const response = await axiosInstance.get(API_ENDPOINTS.EMAIL_VERIFIER.STATS);
  return response.data?.data;
}

export async function checkSingleEmail({ email, forceRecheck = false }) {
  const response = await axiosInstance.post(API_ENDPOINTS.EMAIL_VERIFIER.CHECK, {
    email: typeof email === 'string' ? email.trim().toLowerCase() : email,
    forceRecheck: Boolean(forceRecheck),
  });
  return response.data?.data;
}

export async function createVerificationBatch({ filename, emails }) {
  const response = await axiosInstance.post(API_ENDPOINTS.EMAIL_VERIFIER.BATCHES, {
    filename: filename || undefined,
    emails,
  });
  return response.data?.data;
}

export async function previewVerificationBatchFile({ file, emailColumn } = {}) {
  const formData = new FormData();
  formData.append('file', file);
  if (typeof emailColumn === 'string' && emailColumn.trim()) {
    formData.append('emailColumn', emailColumn.trim());
  }
  const response = await axiosInstance.post(
    API_ENDPOINTS.EMAIL_VERIFIER.BATCH_UPLOAD_PREVIEW,
    formData,
    {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 30000,
    },
  );
  return response.data?.data;
}

export async function createVerificationBatchFromFile({ file, emailColumn, filename } = {}) {
  const formData = new FormData();
  formData.append('file', file);
  if (typeof emailColumn === 'string' && emailColumn.trim()) {
    formData.append('emailColumn', emailColumn.trim());
  }
  if (typeof filename === 'string' && filename.trim()) {
    formData.append('filename', filename.trim());
  }
  const response = await axiosInstance.post(
    API_ENDPOINTS.EMAIL_VERIFIER.BATCH_UPLOAD,
    formData,
    {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 30000,
    },
  );
  return response.data?.data;
}

export async function listVerificationBatches({ page = 1, limit = 15, status } = {}) {
  const params = { page, limit };
  if (status && status !== 'ALL') params.status = status;
  const response = await axiosInstance.get(API_ENDPOINTS.EMAIL_VERIFIER.BATCHES, { params });
  return (
    response.data?.data || {
      items: [],
      pagination: { page: 1, limit, total: 0, totalPages: 0 },
    }
  );
}

export async function getVerificationBatchById(batchId) {
  const response = await axiosInstance.get(API_ENDPOINTS.EMAIL_VERIFIER.BATCH_DETAIL(batchId));
  return response.data?.data;
}

export async function listVerificationResults({
  page = 1,
  limit = 20,
  search,
  status,
  batchId,
} = {}) {
  const params = { page, limit, format: 'json' };
  if (typeof search === 'string' && search.trim()) params.search = search.trim();
  if (status && status !== 'ALL') params.status = status;

  const endpoint = batchId
    ? API_ENDPOINTS.EMAIL_VERIFIER.BATCH_RESULTS(batchId)
    : API_ENDPOINTS.EMAIL_VERIFIER.RESULTS;
  const response = await axiosInstance.get(endpoint, { params });
  return (
    response.data?.data || {
      items: [],
      pagination: { page: 1, limit, total: 0, totalPages: 0 },
    }
  );
}

export async function getVerificationResultById(verificationId) {
  const response = await axiosInstance.get(
    API_ENDPOINTS.EMAIL_VERIFIER.RESULT_DETAIL(verificationId),
  );
  return response.data?.data;
}

export async function downloadVerificationResultsCsv({ search, status, batchId } = {}) {
  const params = { format: 'csv' };
  if (typeof search === 'string' && search.trim()) params.search = search.trim();
  if (status && status !== 'ALL') params.status = status;

  const endpoint = batchId
    ? API_ENDPOINTS.EMAIL_VERIFIER.BATCH_RESULTS(batchId)
    : API_ENDPOINTS.EMAIL_VERIFIER.RESULTS;
  const response = await axiosInstance.get(endpoint, {
    params,
    responseType: 'blob',
    timeout: 30000,
  });

  const url = window.URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute(
    'download',
    batchId
      ? `email-verification-batch-${String(batchId).slice(0, 8)}.csv`
      : 'email-verification-results.csv',
  );
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => window.URL.revokeObjectURL(url), 1000);
}
