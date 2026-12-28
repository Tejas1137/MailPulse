import { Dependencies, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PLATFORM_PERMISSIONS_KEY } from './super-admin-auth.decorators';

@Injectable()
@Dependencies(Reflector)
export class SuperAdminPermissionsGuard {
  constructor(reflector) {
    this.reflector = reflector;
  }

  canActivate(context) {
    const required = this.reflector.getAllAndOverride(PLATFORM_PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;

    const request = context.switchToHttp().getRequest();
    const granted = new Set(request?.platformAdmin?.permissions || []);

    const ok = required.every((perm) => granted.has(perm));
    if (!ok) {
      throw new ForbiddenException({
        code: 'PLATFORM_PERMISSION_DENIED',
        message: 'You do not have platform permission to perform this action.',
      });
    }

    return true;
  }
}
