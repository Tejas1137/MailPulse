import axiosInstance from './axiosInstance';
import { API_ENDPOINTS } from './apiEndpoints';

export async function uploadImportFile({ file, type, onUploadProgress }) {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('type', type);

  const response = await axiosInstance.post(API_ENDPOINTS.IMPORTS.UPLOAD, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 60000,
    onUploadProgress: (evt) => {
      if (typeof onUploadProgress === 'function' && evt?.total) {
        onUploadProgress(Math.min(100, Math.round((evt.loaded * 100) / evt.total)));
      }
    },
  });
  return response.data?.data;
}

export async function previewImportJob(importId) {
  const response = await axiosInstance.post(API_ENDPOINTS.IMPORTS.PREVIEW(importId));
  return response.data?.data;
}

export async function validateImportJob(importId, { columnMapping, config }) {
  const response = await axiosInstance.post(API_ENDPOINTS.IMPORTS.VALIDATE(importId), {
    columnMapping,
    config,
  });
  return response.data?.data;
}

export async function confirmImportJob(importId, { columnMapping, config }) {
  const response = await axiosInstance.post(API_ENDPOINTS.IMPORTS.CONFIRM(importId), {
    columnMapping,
    config,
  });
  return response.data?.data;
}

export async function listImportJobs({ page = 1, limit = 15, type, status } = {}) {
  const params = { page, limit };
  if (type && type !== 'ALL') params.type = type;
  if (status && status !== 'ALL') params.status = status;

  const response = await axiosInstance.get(API_ENDPOINTS.IMPORTS.LIST, { params });
  return (
    response.data?.data || {
      items: [],
      pagination: { page: 1, limit, total: 0, totalPages: 0 },
    }
  );
}

export async function getImportJobById(importId) {
  const response = await axiosInstance.get(API_ENDPOINTS.IMPORTS.DETAIL(importId));
  return response.data?.data;
}

export async function getImportErrors(importId, { page = 1, limit = 50, errorCode, search } = {}) {
  const params = { page, limit, format: 'json' };
  if (errorCode && errorCode !== 'ALL') params.errorCode = errorCode;
  if (typeof search === 'string' && search.trim()) params.search = search.trim();
  const response = await axiosInstance.get(API_ENDPOINTS.IMPORTS.ERRORS(importId), {
    params,
  });
  return (
    response.data?.data || {
      items: [],
      pagination: { page: 1, limit, total: 0, totalPages: 0 },
    }
  );
}

export async function cancelImportJob(importId) {
  const response = await axiosInstance.post(API_ENDPOINTS.IMPORTS.CANCEL(importId));
  return response.data?.data;
}

function triggerBlobDownload(blob, filename) {
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => window.URL.revokeObjectURL(url), 1000);
}

export async function downloadImportErrorsCsv(importId, { errorCode, search } = {}) {
  const params = { format: 'csv' };
  if (errorCode && errorCode !== 'ALL') params.errorCode = errorCode;
  if (typeof search === 'string' && search.trim()) params.search = search.trim();
  const response = await axiosInstance.get(API_ENDPOINTS.IMPORTS.ERRORS(importId), {
    params,
    responseType: 'blob',
    timeout: 30000,
  });
  const filename = `import-errors-${String(importId).slice(0, 8)}.csv`;
  triggerBlobDownload(response.data, filename);
}

export async function downloadSampleImportTemplate(type, format = 'csv') {
  const response = await axiosInstance.get(API_ENDPOINTS.IMPORTS.SAMPLE_TEMPLATE(type), {
    params: { format },
    responseType: 'blob',
    timeout: 20000,
  });
  const filename = `mailpulse-${type.toLowerCase().replace(/_/g, '-')}-sample.${format}`;
  triggerBlobDownload(response.data, filename);
}
