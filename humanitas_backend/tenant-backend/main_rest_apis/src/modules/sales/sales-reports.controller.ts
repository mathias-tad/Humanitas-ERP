import { Controller, Get, Header, Param, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { SALES_REPORTS_PERMISSIONS as P } from './sales.permissions';
import { SalesReportsService, type SalesReportQuery } from './sales-reports.service';

/**
 * Sales Intelligence & Executive Reports (featureslist §4).
 * One permission per endpoint (AGENTS.md rule 27).
 */
@Controller('sales/reports')
@RequireModule('sales')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class SalesReportsController {
  constructor(private readonly reports: SalesReportsService) {}

  @Get('trends')
  @RequirePermissions(P.view)
  trends(@Request() req: AuthenticatedRequest, @Query() q: SalesReportQuery) {
    return this.reports.trends(catalogContext(req), q);
  }

  @Get('funnel')
  @RequirePermissions(P.view)
  funnel(@Request() req: AuthenticatedRequest, @Query() q: SalesReportQuery) {
    return this.reports.funnel(catalogContext(req), q);
  }

  @Get('aged-receivables')
  @RequirePermissions(P.view)
  agedReceivables(@Request() req: AuthenticatedRequest, @Query() q: SalesReportQuery) {
    return this.reports.agedReceivables(catalogContext(req), q);
  }

  @Get('aged-receivables.csv')
  @RequirePermissions(P.export)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="sales-aged-receivables.csv"')
  agedReceivablesCsv(@Request() req: AuthenticatedRequest, @Query() q: SalesReportQuery) {
    return this.reports.exportCsv(catalogContext(req), 'aged-receivables', q);
  }

  @Get('top')
  @RequirePermissions(P.view)
  top(@Request() req: AuthenticatedRequest, @Query() q: SalesReportQuery) {
    return this.reports.top(catalogContext(req), q);
  }

  @Get('quote-conversion')
  @RequirePermissions(P.view)
  quoteConversion(@Request() req: AuthenticatedRequest, @Query() q: SalesReportQuery) {
    return this.reports.quoteConversionRate(catalogContext(req), q);
  }

  @Get('order-to-delivery')
  @RequirePermissions(P.view)
  orderToDelivery(@Request() req: AuthenticatedRequest, @Query() q: SalesReportQuery) {
    return this.reports.orderToDeliveryTime(catalogContext(req), q);
  }

  @Get('order-to-cash')
  @RequirePermissions(P.view)
  orderToCash(@Request() req: AuthenticatedRequest, @Query() q: SalesReportQuery) {
    return this.reports.orderToCashTime(catalogContext(req), q);
  }

  @Get(':kind/export.csv')
  @RequirePermissions(P.export)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="sales-report.csv"')
  exportCsv(@Request() req: AuthenticatedRequest, @Param('kind') kind: string, @Query() q: SalesReportQuery) {
    return this.reports.exportCsv(catalogContext(req), kind, q);
  }
}
