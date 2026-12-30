import { Controller, Get, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { MRP_REPORT_PERMISSIONS as P } from './manufacturing.permissions';
import { MrpReportsService } from './reports.service';
import { MrpReportQueryDto } from './manufacturing.dto';

@Controller('manufacturing/reports')
@RequireModule('manufacturing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class MrpReportsController {
  constructor(private readonly reports: MrpReportsService) {}

  @Get()
  @RequirePermissions(P.view)
  combined(@Request() req: AuthenticatedRequest, @Query() q: MrpReportQueryDto) {
    return this.reports.combinedReport(catalogContext(req), q);
  }

  @Get('overview')
  @RequirePermissions(P.view)
  overview(@Request() req: AuthenticatedRequest) {
    return this.reports.overview(catalogContext(req));
  }

  @Get('production-summary')
  @RequirePermissions(P.view)
  productionSummary(@Request() req: AuthenticatedRequest, @Query() q: MrpReportQueryDto) {
    return this.reports.productionSummary(catalogContext(req), q);
  }

  @Get('yield-scrap')
  @RequirePermissions(P.view)
  yieldAndScrap(@Request() req: AuthenticatedRequest, @Query() q: MrpReportQueryDto) {
    return this.reports.yieldAndScrap(catalogContext(req), q);
  }

  @Get('wip')
  @RequirePermissions(P.view)
  wip(@Request() req: AuthenticatedRequest, @Query() q: MrpReportQueryDto) {
    return this.reports.wipReport(catalogContext(req), q);
  }

  @Get('work-center-load')
  @RequirePermissions(P.view)
  workCenterLoad(@Request() req: AuthenticatedRequest, @Query() q: MrpReportQueryDto) {
    return this.reports.workCenterLoad(catalogContext(req), q);
  }

  @Get('quality')
  @RequirePermissions(P.view)
  qualityAnalytics(@Request() req: AuthenticatedRequest, @Query() q: MrpReportQueryDto) {
    return this.reports.qualityAnalytics(catalogContext(req), q);
  }

  @Get('maintenance')
  @RequirePermissions(P.view)
  maintenanceAnalytics(@Request() req: AuthenticatedRequest, @Query() q: MrpReportQueryDto) {
    return this.reports.maintenanceAnalytics(catalogContext(req), q);
  }

  @Get('oee-trend')
  @RequirePermissions(P.view)
  oeeTrend(@Request() req: AuthenticatedRequest, @Query() q: MrpReportQueryDto) {
    return this.reports.oeeTrend(catalogContext(req), q);
  }
}
