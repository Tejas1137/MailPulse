import {
  Bind,
  Body,
  Controller,
  Dependencies,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { ZodValidationPipe } from '../../common/utils/zod-validation.pipe';
import { InvitationsService } from './invitations.service';
import {
  acceptInvitationSchema,
  createInvitationSchema,
  uuidParamSchema,
} from './invitations.schemas';

@ApiTags('Invitations')
@Controller()
@UseGuards(PermissionsGuard)
@Dependencies(InvitationsService)
export class InvitationsController {
  constructor(invitationsService) {
    this.invitationsService = invitationsService;
  }

  @Post('organizations/:organizationId/invitations')
  @RequirePermissions('team.invite')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @HttpCode(HttpStatus.CREATED)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Invite a user to join the authenticated organization' })
  @ApiParam({ name: 'organizationId', description: 'UUID of the authenticated organization' })
  @ApiResponse({ status: 201, description: 'Invitation created' })
  @ApiResponse({ status: 403, description: 'Insufficient permissions or cross-tenant access' })
  @ApiResponse({ status: 409, description: 'Duplicate pending invite or existing active member' })
  @Bind(
    Param('organizationId', new ZodValidationPipe(uuidParamSchema)),
    CurrentUser(),
    Body(new ZodValidationPipe(createInvitationSchema)),
  )
  createInvitation(organizationId, currentUser, body) {
    return this.invitationsService.createInvitation(organizationId, currentUser, body);
  }

  @Get('organizations/:organizationId/invitations')
  @RequirePermissions('team.view')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'List invitations for the authenticated organization' })
  @ApiParam({ name: 'organizationId', description: 'UUID of the authenticated organization' })
  @ApiResponse({ status: 200, description: 'Organization invitations list' })
  @ApiResponse({ status: 403, description: 'Insufficient permissions or cross-tenant access' })
  @Bind(
    Param('organizationId', new ZodValidationPipe(uuidParamSchema)),
    CurrentUser(),
  )
  listInvitations(organizationId, currentUser) {
    return this.invitationsService.listInvitations(organizationId, currentUser);
  }

  @Post('organizations/:organizationId/invitations/:invitationId/revoke')
  @RequirePermissions('team.invite')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Revoke an organization invitation' })
  @ApiParam({ name: 'organizationId', description: 'UUID of the authenticated organization' })
  @ApiParam({ name: 'invitationId', description: 'UUID of the invitation to revoke' })
  @ApiResponse({ status: 200, description: 'Invitation revoked' })
  @ApiResponse({ status: 403, description: 'Insufficient permissions or cross-tenant access' })
  @ApiResponse({ status: 404, description: 'Invitation not found' })
  @Bind(
    Param('organizationId', new ZodValidationPipe(uuidParamSchema)),
    Param('invitationId', new ZodValidationPipe(uuidParamSchema)),
    CurrentUser(),
  )
  revokeInvitation(organizationId, invitationId, currentUser) {
    return this.invitationsService.revokeInvitation(
      organizationId,
      invitationId,
      currentUser,
    );
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('invitations/accept')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Accept an organization invitation using a secure token' })
  @ApiResponse({ status: 200, description: 'Invitation accepted and membership created' })
  @ApiResponse({ status: 400, description: 'Invalid, expired, used token or missing signup fields' })
  @Bind(Body(new ZodValidationPipe(acceptInvitationSchema)))
  acceptInvitation(body) {
    return this.invitationsService.acceptInvitation(body);
  }
}
