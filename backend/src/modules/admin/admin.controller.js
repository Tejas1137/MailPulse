import {
  Controller,
  Dependencies,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { QUEUE_NAMES } from '../../queues/queue.constants';
import { QueueService } from '../../queues/queue.service';
import { SmtpTransportService } from '../campaigns/smtp-transport.service';
import { Bind } from '@nestjs/common';

const CAMPAIGN_MONITOR_QUEUES = [
  QUEUE_NAMES.CAMPAIGN_SEND,
  QUEUE_NAMES.CAMPAIGN_RECIPIENT,
  QUEUE_NAMES.CAMPAIGN_SCHEDULE,
  QUEUE_NAMES.CAMPAIGN_EVENTS,
];

function assertAdminAccess(currentUser) {
  const slug = String(currentUser?.role?.slug || '').toLowerCase();
  const canUpdateOrg = Boolean(currentUser?.role?.permissions?.organization?.updateSettings);
  if (slug !== 'owner' && slug !== 'admin' && !canUpdateOrg) {
    throw new ForbiddenException('Administrator access is required to view infrastructure status.');
  }
}

@ApiTags('Admin Monitoring')
@ApiBearerAuth('bearer')
@Controller('admin')
@Dependencies(SmtpTransportService, QueueService)
export class AdminController {
  constructor(smtpTransport, queueService) {
    this.smtp = smtpTransport;
    this.queueService = queueService;
  }

  @Get('smtp/status')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Check SMTP server connectivity (never exposes credentials)' })
  @Bind(CurrentUser())
  getSmtpStatus(currentUser) {
    assertAdminAccess(currentUser);
    return this.smtp.verifyConnectivity();
  }

  @Get('queues/campaigns')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Inspect BullMQ campaign queue health and safe error summaries' })
  @Bind(CurrentUser())
  async getCampaignQueuesStatus(currentUser) {
    assertAdminAccess(currentUser);
    const queues = [];

    for (const queueName of CAMPAIGN_MONITOR_QUEUES) {
      const queue = this.queueService.getQueue(queueName);
      const counts = await queue.getJobCounts(
        'waiting',
        'active',
        'completed',
        'failed',
        'delayed',
        'paused',
      );
      const failedJobs = await queue.getJobs(['failed'], 0, 4);
      queues.push({
        name: queueName,
        counts,
        recentFailures: (failedJobs || []).map((job) => ({
          id: job.id,
          name: job.name,
          attemptsMade: job.attemptsMade,
          reason: String(job.failedReason || 'Unknown error').slice(0, 140),
          finishedOn: job.finishedOn || null,
        })),
      });
    }

    return {
      queues,
      checkedAt: new Date().toISOString(),
    };
  }
}
