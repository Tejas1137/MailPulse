import axiosInstance, { refreshAccessToken } from './axiosInstance';
import { API_ENDPOINTS } from './apiEndpoints';

/**
 * Registers a new user and their initial organization.
 * Sends strictly backend-supported fields; never sends confirmPassword.
 */
export async function registerUser({
  organizationName,
  firstName,
  lastName,
  email,
  password,
  timezone,
}) {
  const payload = {
    organizationName: typeof organizationName === 'string' ? organizationName.trim() : '',
    firstName: typeof firstName === 'string' ? firstName.trim() : '',
    lastName: typeof lastName === 'string' ? lastName.trim() : '',
    email: typeof email === 'string' ? email.trim().toLowerCase() : '',
    password,
  };

  if (typeof timezone === 'string' && timezone.trim().length > 0) {
    payload.timezone = timezone.trim();
  }

  const response = await axiosInstance.post(API_ENDPOINTS.AUTH.REGISTER, payload);
  return response.data;
}

/**
 * Authenticates a user with email and password.
 * Optionally includes `organizationId` when selecting among multiple organizations.
 */
export async function loginUser({ email, password, organizationId }) {
  const payload = {
    email: typeof email === 'string' ? email.trim().toLowerCase() : '',
    password,
  };

  if (typeof organizationId === 'string' && organizationId.trim().length > 0) {
    payload.organizationId = organizationId.trim();
  }

  const response = await axiosInstance.post(API_ENDPOINTS.AUTH.LOGIN, payload);
  return response.data;
}

/**
 * Rotates the HttpOnly refresh cookie and restores in-memory auth state.
 */
export async function refreshSession() {
  return refreshAccessToken();
}

/**
 * Revokes the current session and clears the HttpOnly refresh cookie.
 */
export async function logoutUser() {
  const response = await axiosInstance.post(API_ENDPOINTS.AUTH.LOGOUT);
  return response.data;
}

/**
 * Revokes all active sessions for the authenticated user and clears the cookie.
 */
export async function logoutAllSessions() {
  const response = await axiosInstance.post(API_ENDPOINTS.AUTH.LOGOUT_ALL);
  return response.data;
}

/**
 * Fetches the authenticated user's profile, active organization, and role.
 */
export async function getCurrentUser() {
  const response = await axiosInstance.get(API_ENDPOINTS.AUTH.ME);
  return response.data;
}

/**
 * Requests a password reset email without revealing account existence.
 */
export async function requestPasswordReset(email) {
  const payload = {
    email: typeof email === 'string' ? email.trim().toLowerCase() : '',
  };
  const response = await axiosInstance.post(
    API_ENDPOINTS.AUTH.PASSWORD_RESET_REQUEST,
    payload,
  );
  return response.data;
}

/**
 * Confirms a user's email verification token.
 * Tokens are sent exclusively in the POST request body, never in URLs.
 */
export async function confirmEmailVerification(token) {
  const payload = {
    token: typeof token === 'string' ? token.trim() : '',
  };
  const response = await axiosInstance.post(
    API_ENDPOINTS.AUTH.VERIFY_EMAIL_CONFIRM,
    payload,
  );
  return response.data;
}

/**
 * Confirms a password reset with a valid reset token and strong new password.
 * Strictly sends only `{ token, password }`.
 */
export async function confirmPasswordReset({ token, password }) {
  const payload = {
    token: typeof token === 'string' ? token.trim() : '',
    password,
  };
  const response = await axiosInstance.post(
    API_ENDPOINTS.AUTH.PASSWORD_RESET_CONFIRM,
    payload,
  );
  return response.data;
}

/**
 * Accepts an organization invitation.
 * - Existing users: sends strictly `{ token }`.
 * - New users: sends strictly `{ token, firstName, lastName, password }`.
 * Empty optional strings and confirmPassword are never sent.
 */
export async function acceptOrganizationInvitation({
  token,
  firstName,
  lastName,
  password,
}) {
  const payload = {
    token: typeof token === 'string' ? token.trim() : '',
  };

  if (typeof firstName === 'string' && firstName.trim().length > 0) {
    payload.firstName = firstName.trim();
  }
  if (typeof lastName === 'string' && lastName.trim().length > 0) {
    payload.lastName = lastName.trim();
  }
  if (typeof password === 'string' && password.length > 0) {
    payload.password = password;
  }

  const response = await axiosInstance.post(
    API_ENDPOINTS.INVITATIONS.ACCEPT,
    payload,
  );
  return response.data;
}
