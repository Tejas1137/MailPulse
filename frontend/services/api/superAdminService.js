import superAdminAxios from './superAdminAxios';

function unwrap(res) {
  return res?.data?.data ?? res?.data ?? res;
}

export const superAdminService = {
  login: async (payload) => unwrap(await superAdminAxios.post('/super-admin/auth/login', payload)),
  verifyMfaChallenge: async (payload) =>
    unwrap(await superAdminAxios.post('/super-admin/auth/mfa/challenge', payload)),
  getMfaStatus: async () => unwrap(await superAdminAxios.get('/super-admin/auth/mfa/status')),
  startMfaEnrollment: async (currentPassword) =>
    unwrap(await superAdminAxios.post('/super-admin/auth/mfa/enroll/start', { currentPassword })),
  confirmMfaEnrollment: async (code) =>
    unwrap(await superAdminAxios.post('/super-admin/auth/mfa/enroll/confirm', { code })),
  regenerateRecoveryCodes: async (payload) =>
    unwrap(await superAdminAxios.post('/super-admin/auth/mfa/recovery/regenerate', payload)),
  disableMfa: async (payload) =>
    unwrap(await superAdminAxios.post('/super-admin/auth/mfa/disable', payload)),
  logout: async () => unwrap(await superAdminAxios.post('/super-admin/auth/logout', {})),
  logoutAll: async () => unwrap(await superAdminAxios.post('/super-admin/auth/logout-all', {})),
  getMe: async () => unwrap(await superAdminAxios.get('/super-admin/auth/me')),
  getSessions: async () => unwrap(await superAdminAxios.get('/super-admin/auth/sessions')),
  revokeSession: async (id) =>
    unwrap(await superAdminAxios.post(`/super-admin/auth/sessions/${id}/revoke`, {})),

  getDashboard: async (params = {}) =>
    unwrap(await superAdminAxios.get('/super-admin/dashboard', { params })),

  getOrganizations: async (params = {}) =>
    unwrap(await superAdminAxios.get('/super-admin/organizations', { params })),
  getOrganization: async (orgId) =>
    unwrap(await superAdminAxios.get(`/super-admin/organizations/${orgId}`)),
  suspendOrganization: async (orgId, reason) =>
    unwrap(await superAdminAxios.post(`/super-admin/organizations/${orgId}/suspend`, { reason })),
  reactivateOrganization: async (orgId, reason) =>
    unwrap(await superAdminAxios.post(`/super-admin/organizations/${orgId}/reactivate`, { reason })),

  getUsers: async (params = {}) =>
    unwrap(await superAdminAxios.get('/super-admin/users', { params })),
  getUser: async (userId) =>
    unwrap(await superAdminAxios.get(`/super-admin/users/${userId}`)),
  suspendUser: async (userId, reason) =>
    unwrap(await superAdminAxios.post(`/super-admin/users/${userId}/suspend`, { reason })),
  reactivateUser: async (userId, reason) =>
    unwrap(await superAdminAxios.post(`/super-admin/users/${userId}/reactivate`, { reason })),
  revokeUserSessions: async (userId, reason) =>
    unwrap(await superAdminAxios.post(`/super-admin/users/${userId}/revoke-sessions`, { reason })),

  getCampaigns: async (params = {}) =>
    unwrap(await superAdminAxios.get('/super-admin/campaigns', { params })),
  getCampaign: async (id) =>
    unwrap(await superAdminAxios.get(`/super-admin/campaigns/${id}`)),

  getSmtpStatus: async () => unwrap(await superAdminAxios.get('/super-admin/smtp/status')),
  getQueues: async () => unwrap(await superAdminAxios.get('/super-admin/queues')),
  getDomains: async () => unwrap(await superAdminAxios.get('/super-admin/domains')),
  getAbuse: async (params = {}) =>
    unwrap(await superAdminAxios.get('/super-admin/abuse', { params })),
  getSystem: async () => unwrap(await superAdminAxios.get('/super-admin/system')),
  getAuditLogs: async (params = {}) =>
    unwrap(await superAdminAxios.get('/super-admin/audit-logs', { params })),
};
