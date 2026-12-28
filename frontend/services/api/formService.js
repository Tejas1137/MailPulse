import axiosInstance from './axiosInstance';
import { API_ENDPOINTS } from './apiEndpoints';

function unwrap(res) {
  return res?.data?.data ?? res?.data;
}

export async function getFormsMetadata() {
  const res = await axiosInstance.get(API_ENDPOINTS.FORMS.METADATA);
  return unwrap(res);
}

export async function listForms(params = {}) {
  const res = await axiosInstance.get(API_ENDPOINTS.FORMS.LIST, { params });
  return unwrap(res);
}

export async function createForm(payload) {
  const res = await axiosInstance.post(API_ENDPOINTS.FORMS.CREATE, payload);
  return unwrap(res);
}

export async function getFormById(formId) {
  const res = await axiosInstance.get(API_ENDPOINTS.FORMS.DETAIL(formId));
  return unwrap(res);
}

export async function updateForm(formId, payload) {
  const res = await axiosInstance.patch(API_ENDPOINTS.FORMS.UPDATE(formId), payload);
  return unwrap(res);
}

export async function duplicateForm(formId) {
  const res = await axiosInstance.post(API_ENDPOINTS.FORMS.DUPLICATE(formId));
  return unwrap(res);
}

export async function validateForm(formId) {
  const res = await axiosInstance.post(API_ENDPOINTS.FORMS.VALIDATE(formId));
  return unwrap(res);
}

export async function publishForm(formId) {
  const res = await axiosInstance.post(API_ENDPOINTS.FORMS.PUBLISH(formId));
  return unwrap(res);
}

export async function pauseForm(formId) {
  const res = await axiosInstance.post(API_ENDPOINTS.FORMS.PAUSE(formId));
  return unwrap(res);
}

export async function archiveForm(formId) {
  const res = await axiosInstance.post(API_ENDPOINTS.FORMS.ARCHIVE(formId));
  return unwrap(res);
}

export async function deleteForm(formId) {
  const res = await axiosInstance.delete(API_ENDPOINTS.FORMS.DELETE(formId));
  return unwrap(res);
}

export async function getFormSubmissionsSummary(formId) {
  const res = await axiosInstance.get(API_ENDPOINTS.FORMS.SUBMISSIONS_SUMMARY(formId));
  return unwrap(res);
}

export async function listFormSubmissions(formId, params = {}) {
  const res = await axiosInstance.get(API_ENDPOINTS.FORMS.SUBMISSIONS(formId), { params });
  return unwrap(res);
}

export async function exportFormSubmissionsCsv(formId, params = {}) {
  const res = await axiosInstance.get(API_ENDPOINTS.FORMS.SUBMISSIONS_EXPORT(formId), {
    params,
    responseType: 'blob',
  });
  const url = window.URL.createObjectURL(new Blob([res.data], { type: 'text/csv;charset=utf-8;' }));
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `form-submissions-${formId}.csv`);
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => window.URL.revokeObjectURL(url), 1000);
}

// Public endpoints (no auth required)
export async function getPublicForm(slug) {
  const res = await axiosInstance.get(API_ENDPOINTS.PUBLIC.FORM(slug));
  return unwrap(res);
}

export async function submitPublicForm(slug, payload) {
  const res = await axiosInstance.post(API_ENDPOINTS.PUBLIC.FORM_SUBMIT(slug), payload);
  return unwrap(res);
}
