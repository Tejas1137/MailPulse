import {
  Bind,
  Body,
  Controller,
  Dependencies,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator';
import { CampaignSendingService } from './campaign-sending.service';
import { verifyWebhookSignature } from './unsubscribe-token.util';

/**
 * Authenticated ingestion endpoint for future Postfix DSN / bounce / complaint events.
 * Requires `X-MailPulse-Signature` HMAC-SHA256 matching `DELIVERY_EVENT_WEBHOOK_SECRET`.
 * Fails closed when the secret is not configured.
 */
@ApiTags('Delivery Event Webhooks')
@Controller('webhooks/campaign-events')
@Dependencies(CampaignSendingService, ConfigService)
export class CampaignEventsController {
  constructor(campaignSendingService, configService) {
    this.sending = campaignSendingService;
    this.configService = configService;
  }

  @Post()
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Ingest HMAC-signed Postfix delivery/bounce/complaint events' })
  @Bind(Headers('x-mailpulse-signature'), Body())
  ingest(signature, body) {
    const secret = this.configService.get('campaignSending.deliveryEventWebhookSecret');
    if (!secret) {
      throw new ServiceUnavailableException({
        code: 'WEBHOOK_NOT_CONFIGURED',
        message: 'DELIVERY_EVENT_WEBHOOK_SECRET is not configured.',
      });
    }
    if (!verifyWebhookSignature(body, signature, secret)) {
      throw new UnauthorizedException('Invalid delivery event webhook signature.');
    }
    return this.sending.ingestDeliveryEvent(body);
  }
}
