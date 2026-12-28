import axiosInstance from './axiosInstance';
import { API_ENDPOINTS } from './apiEndpoints';

async function fetchHealthCheck(endpoint) {
  try {
    const response = await axiosInstance.get(endpoint);
    return {
      reachable: true,
      httpStatus: response.status,
      payload: response.data,
      errorMessage: null,
    };
  } catch (error) {
    return {
      reachable: Boolean(error.status),
      httpStatus: error.status || null,
      payload: error.data || null,
      errorMessage: error.message || 'Unable to verify service health.',
    };
  }
}

export const healthService = {
  checkBackend: () => fetchHealthCheck(API_ENDPOINTS.HEALTH.BACKEND),
  checkDatabase: () => fetchHealthCheck(API_ENDPOINTS.HEALTH.DATABASE),
  checkRedis: () => fetchHealthCheck(API_ENDPOINTS.HEALTH.REDIS),
};
