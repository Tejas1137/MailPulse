import { createParamDecorator, SetMetadata } from '@nestjs/common';

export const SUPER_ADMIN_PUBLIC_KEY = 'super_admin_public';
export const SuperAdminPublic = () => SetMetadata(SUPER_ADMIN_PUBLIC_KEY, true);

export const PLATFORM_PERMISSIONS_KEY = 'platform_admin_permissions';
export const RequirePlatformPermissions = (...permissions) =>
  SetMetadata(PLATFORM_PERMISSIONS_KEY, permissions);

export const CurrentPlatformAdmin = createParamDecorator((_data, ctx) => {
  const request = ctx.switchToHttp().getRequest();
  return request.platformAdmin || null;
});
