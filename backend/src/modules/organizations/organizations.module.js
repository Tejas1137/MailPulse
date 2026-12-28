import { Module } from '@nestjs/common';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { UsersModule } from '../users/users.module';
import { OrganizationsService } from './organizations.service';
import { InvitationsController } from './invitations.controller';
import { InvitationsService } from './invitations.service';

@Module({
  imports: [UsersModule],
  controllers: [InvitationsController],
  providers: [OrganizationsService, InvitationsService, PermissionsGuard],
  exports: [OrganizationsService, InvitationsService, PermissionsGuard],
})
export class OrganizationsModule {}
