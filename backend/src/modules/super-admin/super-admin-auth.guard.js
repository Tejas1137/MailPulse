import {
  Dependencies,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import jwt from 'jsonwebtoken';
import { PrismaService } from '../../database/prisma.service';
import {
  PLATFORM_JWT_AUDIENCE,
  PLATFORM_JWT_ISSUER,
  PLATFORM_ROLE_PERMISSIONS,
  PLATFORM_TOKEN_TYPE,
  resolvePlatformJwtSecret,
} from './super-admin.constants';
import { SUPER_ADMIN_PUBLIC_KEY } from './super-admin-auth.decorators';

/**
 * Completely isolated authentication guard for `/api/v1/super-admin/*`.
 * NEVER accepts customer JWTs, organization owner tokens, or API keys.
 */
@Injectable()
@Dependencies(Reflector, PrismaService, ConfigService)
export class SuperAdminAuthGuard {
  constructor(reflector, prismaService, configService) {
    this.reflector = reflector;
    this.prisma = prismaService;
    this.configService = configService;
  }

  async canActivate(context) {
    const isPublic = this.reflector.getAllAndOverride(SUPER_ADMIN_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest();
    const authHeader = request?.headers?.authorization;
    if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException({
        code: 'PLATFORM_AUTH_REQUIRED',
        message: 'Platform administrator authentication is required.',
      });
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new UnauthorizedException({
        code: 'PLATFORM_AUTH_REQUIRED',
        message: 'Platform administrator authentication is required.',
      });
    }

    let payload;
    try {
      const secret = resolvePlatformJwtSecret(this.configService);
      payload = jwt.verify(token, secret, {
        issuer: PLATFORM_JWT_ISSUER,
        audience: PLATFORM_JWT_AUDIENCE,
        algorithms: ['HS256'],
      });
    } catch {
      throw new UnauthorizedException({
        code: 'INVALID_PLATFORM_TOKEN',
        message: 'Invalid or expired platform administrator token.',
      });
    }

    if (payload?.tokenType !== PLATFORM_TOKEN_TYPE || !payload?.sub || !payload?.sessionId) {
      throw new UnauthorizedException({
        code: 'INVALID_PLATFORM_TOKEN',
        message: 'Invalid platform administrator token claims.',
      });
    }

    const session = await this.prisma.platformAdminSession.findUnique({
      where: { id: payload.sessionId },
      include: {
        platformAdmin: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            role: true,
            status: true,
            mfaEnabled: true,
            lastLoginAt: true,
          },
        },
      },
    });

    if (
      !session ||
      session.platformAdminId !== payload.sub ||
      session.revokedAt !== null ||
      new Date(session.expiresAt) <= new Date()
    ) {
      throw new UnauthorizedException({
        code: 'PLATFORM_SESSION_INVALID',
        message: 'Platform administrator session has been revoked or expired.',
      });
    }

    if (!session.platformAdmin || session.platformAdmin.status !== 'ACTIVE') {
      throw new UnauthorizedException({
        code: 'PLATFORM_ADMIN_SUSPENDED',
        message: 'This platform administrator account is suspended.',
      });
    }

    const permissions = PLATFORM_ROLE_PERMISSIONS[session.platformAdmin.role] || [];
    request.platformAdmin = {
      id: session.platformAdmin.id,
      email: session.platformAdmin.email,
      firstName: session.platformAdmin.firstName,
      lastName: session.platformAdmin.lastName,
      role: session.platformAdmin.role,
      status: session.platformAdmin.status,
      mfaEnabled: Boolean(session.platformAdmin.mfaEnabled),
      sessionId: session.id,
      permissions,
    };

    return true;
  }
}
