import { Module } from '@nestjs/common';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { AssetsController } from './assets.controller';
import { MjmlCompilerService } from './compiler/mjml-compiler.service';
import { PublicAssetsController } from './public-assets.controller';
import { RssPreviewController } from './rss-preview.controller';
import { RssPreviewService } from './rss-preview.service';
import { TemplateAssetsService } from './template-assets.service';
import { TemplatesController } from './templates.controller';
import { TemplatesService } from './templates.service';

@Module({
  // Register specific prefixes (/templates/rss) BEFORE TemplatesController (/templates/:templateId).
  controllers: [
    AssetsController,
    PublicAssetsController,
    RssPreviewController,
    TemplatesController,
  ],
  providers: [
    MjmlCompilerService,
    RssPreviewService,
    TemplatesService,
    TemplateAssetsService,
    PermissionsGuard,
  ],
  exports: [MjmlCompilerService, RssPreviewService, TemplatesService, TemplateAssetsService],
})
export class TemplatesModule {}
