import axiosInstance from './axiosInstance';
import { API_ENDPOINTS } from './apiEndpoints';

function unwrap(response) {
  return response?.data?.data ?? response?.data;
}

export async function getAutomationSummary() {
  const res = await axiosInstance.get(API_ENDPOINTS.AUTOMATIONS.SUMMARY);
  return unwrap(res);
}

export async function getAutomationMetadata() {
  const res = await axiosInstance.get(API_ENDPOINTS.AUTOMATIONS.METADATA);
  return unwrap(res);
}

export async function listAutomations(params = {}) {
  const res = await axiosInstance.get(API_ENDPOINTS.AUTOMATIONS.LIST, { params });
  return unwrap(res);
}

export async function createAutomation(payload) {
  const res = await axiosInstance.post(API_ENDPOINTS.AUTOMATIONS.CREATE, payload);
  return unwrap(res);
}

export async function getAutomationById(workflowId) {
  const res = await axiosInstance.get(API_ENDPOINTS.AUTOMATIONS.DETAIL(workflowId));
  return unwrap(res);
}

export async function updateAutomation(workflowId, payload) {
  const res = await axiosInstance.patch(API_ENDPOINTS.AUTOMATIONS.UPDATE(workflowId), payload);
  return unwrap(res);
}

export async function validateAutomation(workflowId) {
  const res = await axiosInstance.post(API_ENDPOINTS.AUTOMATIONS.VALIDATE(workflowId));
  return unwrap(res);
}

export async function publishAutomation(workflowId) {
  const res = await axiosInstance.post(API_ENDPOINTS.AUTOMATIONS.PUBLISH(workflowId));
  return unwrap(res);
}

export async function pauseAutomation(workflowId) {
  const res = await axiosInstance.post(API_ENDPOINTS.AUTOMATIONS.PAUSE(workflowId));
  return unwrap(res);
}

export async function resumeAutomation(workflowId) {
  const res = await axiosInstance.post(API_ENDPOINTS.AUTOMATIONS.RESUME(workflowId));
  return unwrap(res);
}

export async function cancelAutomation(workflowId) {
  const res = await axiosInstance.post(API_ENDPOINTS.AUTOMATIONS.CANCEL(workflowId));
  return unwrap(res);
}

export async function listAutomationExecutions(workflowId, params = {}) {
  const url = workflowId
    ? API_ENDPOINTS.AUTOMATIONS.WORKFLOW_EXECUTIONS(workflowId)
    : API_ENDPOINTS.AUTOMATIONS.EXECUTIONS;
  const res = await axiosInstance.get(url, { params });
  return unwrap(res);
}

export async function getAutomationExecutionById(executionId) {
  const res = await axiosInstance.get(API_ENDPOINTS.AUTOMATIONS.EXECUTION_DETAIL(executionId));
  return unwrap(res);
}

export async function retryAutomationExecution(executionId) {
  const res = await axiosInstance.post(API_ENDPOINTS.AUTOMATIONS.RETRY_EXECUTION(executionId));
  return unwrap(res);
}
