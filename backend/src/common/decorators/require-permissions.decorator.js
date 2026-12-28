import { SetMetadata } from '@nestjs/common';

export const REQUIRED_PERMISSIONS_KEY = 'requiredPermissions';

/**
 * Declares one or more dot-path permission keys (e.g. "team.invite", "team.view")
 * checked against the authenticated user's verified organization role permissions.
 */
export const RequirePermissions = (...permissions) =>
  SetMetadata(REQUIRED_PERMISSIONS_KEY, permissions);
