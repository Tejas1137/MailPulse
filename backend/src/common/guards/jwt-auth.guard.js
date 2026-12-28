import {
  Dependencies,
  Injectable,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../database/prisma.service';
import { OrganizationsService } from '../../modules/organizations/organizations.service';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

function extractBearerToken(request) {
  const header = request?.headers?.authorization;
  if (typeof header !== 'string') {
    return null;
  }

  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    return null;
  }

  return token.trim();
}

@Injectable()
@Dependencies(Reflector, JwtService, ConfigService, PrismaService, OrganizationsService)
export class JwtAuthGuard {
  constructor(reflector, jwtService, configService, prismaService, organizationsService) {
    this.reflector = reflector;
    this.jwtService = jwtService;
    this.configService = configService;
    this.prismaService = prismaService;
    this.organizationsService = organizationsService;
  }

  async canActivate(context) {
    const isPublic = this.reflector.getAllAndOverride(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const token = extractBearerToken(request);

    if (!token) {
      throw new UnauthorizedException('Authentication token is required.');
    }

    const accessSecret = this.configService.get('jwt.accessSecret');
    if (!accessSecret) {
      throw new InternalServerErrorException('JWT access token configuration is missing.');
    }

    let payload;
    try {
      payload = await this.jwtService.verifyAsync(token, {
        secret: accessSecret,
        issuer: this.configService.get('jwt.issuer'),
        audience: this.configService.get('jwt.audience'),
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired authentication token.');
    }

    const userId = payload?.sub;
    const sessionId = payload?.sessionId;
    const organizationId = payload?.organizationId;

    if (!userId || !sessionId || !organizationId) {
      throw new UnauthorizedException('Invalid authentication token payload.');
    }

    const session = await this.prismaService.session.findUnique({
      where: { id: sessionId },
      select: {
        id: true,
        userId: true,
        organizationId: true,
        expiresAt: true,
        revokedAt: true,
      },
    });

    if (
      !session ||
      session.revokedAt !== null ||
      session.expiresAt <= new Date() ||
      session.userId !== userId ||
      session.organizationId !== organizationId
    ) {
      throw new UnauthorizedException('Session is invalid or has expired.');
    }

    let membership;
    try {
      membership = await this.organizationsService.verifyActiveMembership(
        this.prismaService,
        userId,
        organizationId,
      );
    } catch {
      throw new UnauthorizedException('Active organization membership is required.');
    }

    request.user = {
      userId: membership.user.id,
      sessionId: session.id,
      organizationId: membership.organization.id,
      profile: membership.user,
      organization: membership.organization,
      membershipId: membership.membershipId,
      membershipStatus: membership.status,
      joinedAt: membership.joinedAt,
      role: membership.role,
    };

    return true;
  }
}
