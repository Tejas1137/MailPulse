import { Module } from '@nestjs/common';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { FormsModule } from '../forms/forms.module';
import { LandingPagesController } from './landing-pages.controller';
import { LandingPagesService } from './landing-pages.service';
import { PublicLandingPagesController } from './public-landing-pages.controller';

@Module({
  imports: [FormsModule],
  controllers: [LandingPagesController, PublicLandingPagesController],
  providers: [LandingPagesService, PermissionsGuard],
  exports: [LandingPagesService],
})
export class LandingPagesModule {}
