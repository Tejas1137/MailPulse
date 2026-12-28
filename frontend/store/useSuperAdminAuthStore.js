import { create } from 'zustand';

/**
 * Strictly in-memory Super Admin authentication store.
 * Completely separate from customer `useAuthStore`.
 * Never writes access tokens or CSRF tokens to localStorage or sessionStorage.
 */
export const useSuperAdminAuthStore = create((set) => ({
  accessToken: null,
  csrfToken: null,
  admin: null,
  sessionId: null,
  isAuthenticated: false,
  authStatus: 'idle', // 'idle' | 'loading' | 'authenticated' | 'unauthenticated'

  setSession: ({ accessToken, csrfToken, admin, sessionId }) =>
    set({
      accessToken: accessToken || null,
      csrfToken: csrfToken || null,
      admin: admin || null,
      sessionId: sessionId || null,
      isAuthenticated: Boolean(accessToken && admin),
      authStatus: accessToken && admin ? 'authenticated' : 'unauthenticated',
    }),

  setAuthStatus: (authStatus) => set({ authStatus }),

  clearSession: () =>
    set({
      accessToken: null,
      csrfToken: null,
      admin: null,
      sessionId: null,
      isAuthenticated: false,
      authStatus: 'unauthenticated',
    }),
}));
