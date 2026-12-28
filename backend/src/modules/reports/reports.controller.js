import {
  Bind,
  Controller,
  Dependencies,
  Get,
  HttpCode,
  HttpStatus,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { ReportsService } from './reports.service';

@ApiTags('Reports')
@ApiBearerAuth('bearer')
@Controller('reports')
@UseGuards(PermissionsGuard)
@Dependencies(ReportsService)
export class ReportsController {
  constructor(reportsService) {
    this.reports = reportsService;
  }

  @Get('overview')
  @RequirePermissions('reports.view')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get aggregated delivery and engagement report overview' })
  @Bind(CurrentUser(), Query())
  getOverview(currentUser, query) {
    return this.reports.getOverview(currentUser.organizationId, query || {});
  }

  @Get('campaigns')
  @RequirePermissions('reports.view')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get paginated per-campaign performance summary' })
  @Bind(CurrentUser(), Query())
  getCampaigns(currentUser, query) {
    return this.reports.getCampaignReportRows(currentUser.organizationId, query || {});
  }

  @Get('export')
  @RequirePermissions('reports.export')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Export report data as safe CSV' })
  @Bind(CurrentUser(), Query(), Res())
  async exportCsv(currentUser, query, res) {
    const file = await this.reports.exportReportCsv(currentUser.organizationId, query || {});
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(200).end(file.csv);
  }
}
