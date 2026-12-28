import {
  Bind,
  Body,
  Controller,
  Dependencies,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { ZodValidationPipe } from '../../common/utils/zod-validation.pipe';
import {
  createExperimentSchema,
  selectWinnerSchema,
  updateExperimentSchema,
  uuidParamSchema,
} from './experiments.schemas';
import { ExperimentsService } from './experiments.service';

@ApiTags('Campaign Experiments & Optimization')
@ApiBearerAuth('bearer')
@Controller()
@UseGuards(PermissionsGuard)
@Dependencies(ExperimentsService)
export class ExperimentsController {
  constructor(experimentsService) {
    this.experiments = experimentsService;
  }

  @Get('campaigns/:campaignId/experiments')
  @RequirePermissions('campaigns.read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List A/B experiments for a campaign' })
  @Bind(CurrentUser(), Param('campaignId', new ZodValidationPipe(uuidParamSchema)))
  list(currentUser, campaignId) {
    return this.experiments.listExperiments(currentUser.organizationId, campaignId);
  }

  @Post('campaigns/:campaignId/experiments')
  @RequirePermissions('campaigns.create')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new A/B test experiment for a campaign' })
  @Bind(
    CurrentUser(),
    Param('campaignId', new ZodValidationPipe(uuidParamSchema)),
    Body(new ZodValidationPipe(createExperimentSchema)),
  )
  create(currentUser, campaignId, body) {
    return this.experiments.createExperiment(currentUser, campaignId, body);
  }

  @Get('campaigns/:campaignId/optimizations')
  @RequirePermissions('campaigns.read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get evidence-based campaign optimization recommendations' })
  @Bind(CurrentUser(), Param('campaignId', new ZodValidationPipe(uuidParamSchema)))
  getOptimizations(currentUser, campaignId) {
    return this.experiments.getCampaignOptimizations(currentUser.organizationId, campaignId);
  }

  @Get('experiments/:experimentId')
  @RequirePermissions('campaigns.read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get A/B experiment configuration and variants' })
  @Bind(CurrentUser(), Param('experimentId', new ZodValidationPipe(uuidParamSchema)))
  getById(currentUser, experimentId) {
    return this.experiments.getExperimentById(currentUser.organizationId, experimentId);
  }

  @Patch('experiments/:experimentId')
  @RequirePermissions('campaigns.update')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update a DRAFT or READY A/B experiment' })
  @Bind(
    CurrentUser(),
    Param('experimentId', new ZodValidationPipe(uuidParamSchema)),
    Body(new ZodValidationPipe(updateExperimentSchema)),
  )
  update(currentUser, experimentId, body) {
    return this.experiments.updateExperiment(currentUser, experimentId, body);
  }

  @Post('experiments/:experimentId/validate')
  @RequirePermissions('campaigns.update')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Validate experiment and preview deterministic traffic allocation' })
  @Bind(
    CurrentUser(),
    Param('experimentId', new ZodValidationPipe(uuidParamSchema)),
    Body(),
  )
  validate(currentUser, experimentId, body) {
    return this.experiments.validateExperiment(currentUser.organizationId, experimentId, {
      markReady: Boolean(body?.markReady),
    });
  }

  @Post('experiments/:experimentId/start')
  @RequirePermissions('campaigns.manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Start experiment in non-sending mode and persist deterministic assignments' })
  @Bind(CurrentUser(), Param('experimentId', new ZodValidationPipe(uuidParamSchema)))
  start(currentUser, experimentId) {
    return this.experiments.startExperiment(currentUser, experimentId);
  }

  @Post('experiments/:experimentId/complete')
  @RequirePermissions('campaigns.manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Complete a running experiment' })
  @Bind(CurrentUser(), Param('experimentId', new ZodValidationPipe(uuidParamSchema)))
  complete(currentUser, experimentId) {
    return this.experiments.completeExperiment(currentUser, experimentId);
  }

  @Post('experiments/:experimentId/cancel')
  @RequirePermissions('campaigns.manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel an experiment' })
  @Bind(CurrentUser(), Param('experimentId', new ZodValidationPipe(uuidParamSchema)))
  cancel(currentUser, experimentId) {
    return this.experiments.cancelExperiment(currentUser, experimentId);
  }

  @Get('experiments/:experimentId/results')
  @RequirePermissions('campaigns.read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get real variant metrics and rule-based winner evaluation' })
  @Bind(CurrentUser(), Param('experimentId', new ZodValidationPipe(uuidParamSchema)))
  getResults(currentUser, experimentId) {
    return this.experiments.getExperimentResults(currentUser.organizationId, experimentId);
  }

  @Post('experiments/:experimentId/select-winner')
  @RequirePermissions('campaigns.manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Select an experiment winner manually or via configured rules' })
  @Bind(
    CurrentUser(),
    Param('experimentId', new ZodValidationPipe(uuidParamSchema)),
    Body(new ZodValidationPipe(selectWinnerSchema)),
  )
  selectWinner(currentUser, experimentId, body) {
    return this.experiments.selectWinner(currentUser, experimentId, body);
  }
}
