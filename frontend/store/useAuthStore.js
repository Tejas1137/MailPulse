import { create } from 'zustand';

/**
 * Strictly in-memory authentication store.
 *
 * Security rules:
 * - Access tokens are NEVER written to localStorage, sessionStorage, or JS-accessible cookies.
 * - Refresh tokens live exclusively in the backend-managed HttpOnly cookie.
 * - Reloading the page restores the session via a single-flight POST /auth/refresh call.
 */
export const useAuthStore = create((set) => ({
  accessToken: null,
  user: null,
  organization: null,
  membership: null,
  isAuthenticated: false,
  authStatus: 'idle', // 'idle' | 'loading' | 'authenticated' | 'unauthenticated'

  setSession: ({ accessToken, user, organization, membership }) =>
    set({
      accessToken: accessToken || null,
      user: user || null,
      organization: organization || null,
      membership: membership || null,
      isAuthenticated: Boolean(accessToken && user),
      authStatus: accessToken && user ? 'authenticated' : 'unauthenticated',
    }),

  setAuthStatus: (authStatus) => set({ authStatus }),

  clearSession: () =>
    set({
      accessToken: null,
      user: null,
      organization: null,
      membership: null,
      isAuthenticated: false,
      authStatus: 'unauthenticated',
    }),
}));
