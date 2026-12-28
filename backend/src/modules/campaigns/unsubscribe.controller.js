import {
  Bind,
  Controller,
  Dependencies,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator';
import { CampaignSendingService } from './campaign-sending.service';

@ApiTags('Public Unsubscribe')
@Controller('public/unsubscribe')
@Dependencies(CampaignSendingService)
export class UnsubscribeController {
  constructor(campaignSendingService) {
    this.sending = campaignSendingService;
  }

  @Get(':token')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Preview signed unsubscribe link (no login required)' })
  @Bind(Param('token'))
  preview(token) {
    return this.sending.previewUnsubscribe(token);
  }

  @Post(':token')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Process unsubscribe or RFC 8058 One-Click unsubscribe' })
  @Bind(Param('token'))
  unsubscribe(token) {
    return this.sending.processUnsubscribe(token, 'one_click_or_web');
  }
}
