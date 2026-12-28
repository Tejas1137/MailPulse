import axios from 'axios';
import { env } from '@/config/env';
import { useAuthStore } from '@/store/useAuthStore';
import { extractApiErrorMessage } from '@/utils/handleApiError';
import { API_ENDPOINTS } from './apiEndpoints';

const SKIP_REFRESH_PATHS = [
  API_ENDPOINTS.AUTH.LOGIN,
  API_ENDPOINTS.AUTH.REGISTER,
  API_ENDPOINTS.AUTH.REFRESH,
  API_ENDPOINTS.AUTH.LOGOUT,
  API_ENDPOINTS.AUTH.VERIFY_EMAIL_CONFIRM,
  API_ENDPOINTS.AUTH.PASSWORD_RESET_REQUEST,
  API_ENDPOINTS.AUTH.PASSWORD_RESET_CONFIRM,
  API_ENDPOINTS.INVITATIONS.ACCEPT,
];

const axiosInstance = axios.create({
  baseURL: env.apiUrl,
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
  withCredentials: true,
});

// Separate bare client used solely for POST /auth/refresh to avoid interceptor recursion.
const refreshClient = axios.create({
  baseURL: env.apiUrl,
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
  withCredentials: true,
});

let inFlightRefreshPromise = null;

function shouldSkipRefresh(url) {
  if (typeof url !== 'string') {
    return false;
  }
  return SKIP_REFRESH_PATHS.some((path) => url.includes(path));
}

function normalizeAxiosError(error) {
  const normalizedError = new Error(extractApiErrorMessage(error));
  normalizedError.status = error.response?.status || null;
  normalizedError.code = error.code || null;
  normalizedError.data = error.response?.data || null;
  return normalizedError;
}

/**
 * Performs a single-flight refresh token rotation via HttpOnly cookie.
 * Concurrent callers share the exact same promise so rotating refresh tokens
 * never trigger false replay/reuse detection.
 */
export async function refreshAccessToken() {
  if (inFlightRefreshPromise) {
    return inFlightRefreshPromise;
  }

  inFlightRefreshPromise = (async () => {
    try {
      const response = await refreshClient.post(API_ENDPOINTS.AUTH.REFRESH);
      const data = response.data?.data;

      if (!data?.accessToken || !data?.user) {
        useAuthStore.getState().clearSession();
        return null;
      }

      useAuthStore.getState().setSession({
        accessToken: data.accessToken,
        user: data.user,
        organization: data.organization || null,
        membership: data.membership || null,
      });

      return data;
    } catch {
      useAuthStore.getState().clearSession();
      return null;
    } finally {
      inFlightRefreshPromise = null;
    }
  })();

  return inFlightRefreshPromise;
}

axiosInstance.interceptors.request.use(
  (config) => {
    const accessToken = useAuthStore.getState().accessToken;
    if (accessToken && !config.headers?.Authorization) {
      config.headers = config.headers || {};
      config.headers.Authorization = `Bearer ${accessToken}`;
    }
    return config;
  },
  (error) => Promise.reject(error),
);

axiosInstance.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const status = error.response?.status;

    if (
      status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !shouldSkipRefresh(originalRequest.url)
    ) {
      originalRequest._retry = true;

      const refreshed = await refreshAccessToken();
      if (refreshed?.accessToken) {
        originalRequest.headers = originalRequest.headers || {};
        originalRequest.headers.Authorization = `Bearer ${refreshed.accessToken}`;
        return axiosInstance(originalRequest);
      }
    }

    return Promise.reject(normalizeAxiosError(error));
  },
);

export default axiosInstance;
