import { Dependencies, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { REQUIRED_PERMISSIONS_KEY } from '../decorators/require-permissions.decorator';

function hasPermission(permissionsMatrix, permissionKey) {
  if (!permissionsMatrix || typeof permissionsMatrix !== 'object') {
    return false;
  }

  const segments = permissionKey.split('.');
  let current = permissionsMatrix;

  for (const segment of segments) {
    if (!current || typeof current !== 'object' || !(segment in current)) {
      return false;
    }
    current = current[segment];
  }

  return current === true;
}

@Injectable()
@Dependencies(Reflector)
export class PermissionsGuard {
  constructor(reflector) {
    this.reflector = reflector;
  }

  canActivate(context) {
    const requiredPermissions = this.reflector.getAllAndOverride(
      REQUIRED_PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredPermissions || requiredPermissions.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const rolePermissions = request?.user?.role?.permissions;

    const authorized = requiredPermissions.every((permissionKey) =>
      hasPermission(rolePermissions, permissionKey),
    );

    if (!authorized) {
      throw new ForbiddenException('You do not have permission to perform this action.');
    }

    return true;
  }
}
