import axios from 'axios';
import { env } from '@/config/env';
import { useSuperAdminAuthStore } from '@/store/useSuperAdminAuthStore';

function readCookie(name) {
  if (typeof document === 'undefined') return null;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = document.cookie.match(new RegExp(`(?:^|; )${escaped}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

const superAdminAxios = axios.create({
  baseURL: env.apiUrl,
  withCredentials: true,
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
});

let refreshPromise = null;

export async function refreshSuperAdminSession() {
  if (refreshPromise) return refreshPromise;
  const store = useSuperAdminAuthStore.getState();
  const csrf = store.csrfToken || readCookie('mp_platform_csrf');

  refreshPromise = axios
    .post(
      `${env.apiUrl}/super-admin/auth/refresh`,
      {},
      {
        withCredentials: true,
        headers: csrf ? { 'X-Platform-CSRF': csrf } : {},
      },
    )
    .then((res) => {
      const payload = res?.data?.data ?? res?.data;
      if (payload?.accessToken && payload?.admin) {
        useSuperAdminAuthStore.getState().setSession(payload);
        return payload.accessToken;
      }
      useSuperAdminAuthStore.getState().clearSession();
      return null;
    })
    .catch(() => {
      useSuperAdminAuthStore.getState().clearSession();
      return null;
    })
    .finally(() => {
      refreshPromise = null;
    });

  return refreshPromise;
}

superAdminAxios.interceptors.request.use((config) => {
  const store = useSuperAdminAuthStore.getState();
  const token = store.accessToken;
  const csrf = store.csrfToken || readCookie('mp_platform_csrf');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  if (csrf) {
    config.headers['X-Platform-CSRF'] = csrf;
  }
  return config;
});

superAdminAxios.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error?.config;
    const isAuthRoute = String(original?.url || '').includes('/super-admin/auth/');
    if (error?.response?.status === 401 && original && !original._saRetry && !isAuthRoute) {
      original._saRetry = true;
      const newToken = await refreshSuperAdminSession();
      if (newToken) {
        original.headers.Authorization = `Bearer ${newToken}`;
        return superAdminAxios(original);
      }
    }
    return Promise.reject(error);
  },
);

export default superAdminAxios;
