import { BadRequestException, Controller, ForbiddenException, Get, Header, Param, Query, Request, Res, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { INVENTORY_REPORT_PERMISSIONS as R } from './inventory.permissions';
import { canSeeMoney, hideReportMoney } from './reports.money';
import { InventoryReportsService, type ReportQuery } from './reports.service';
import { PIVOT_DIMENSIONS, PIVOT_MEASURES, type PivotDimension, type PivotMeasure, type ValuationGroup } from './reports.rules';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const REPORT_KINDS = ['valuation', 'moves', 'aging', 'slow-movers', 'expiring', 'stocktake-variance', 'cost-variances'] as const;

const int = (v: string | undefined, name: string, min: number, max: number) => {
  if (v === undefined || v === '') return undefined;
  const x = Number(v);
  if (!Number.isInteger(x) || x < min || x > max) throw new BadRequestException(`${name} must be a whole number from ${min} to ${max}`);
  return x;
};

function parse(q: Record<string, string | undefined>, req: AuthenticatedRequest): ReportQuery {
  for (const k of ['warehouse_id', 'product_id', 'category_id']) if (q[k] && !UUID.test(q[k] as string)) throw new BadRequestException(`${k} must be a UUID`);
  for (const k of ['from', 'to', 'at']) if (q[k] && !DAY.test(q[k] as string)) throw new BadRequestException(`${k} must be a date (YYYY-MM-DD)`);
  if (q.group && !['product', 'category', 'warehouse'].includes(q.group)) throw new BadRequestException('group must be product, category or warehouse');
  if (q.rows && !(PIVOT_DIMENSIONS as readonly string[]).includes(q.rows)) throw new BadRequestException(`rows must be one of ${PIVOT_DIMENSIONS.join(', ')}`);
  if (q.cols && q.cols !== 'none' && !(PIVOT_DIMENSIONS as readonly string[]).includes(q.cols)) throw new BadRequestException(`cols must be none or one of ${PIVOT_DIMENSIONS.join(', ')}`);
  if (q.measure && !(PIVOT_MEASURES as readonly string[]).includes(q.measure)) throw new BadRequestException(`measure must be one of ${PIVOT_MEASURES.join(', ')}`);
  if (q.direction && !['in', 'out', 'internal'].includes(q.direction)) throw new BadRequestException('direction must be in, out or internal');
  if (q.status && !['dead', 'slow', 'moving', 'expired', 'week', 'month', 'later'].includes(q.status)) throw new BadRequestException('Unknown status');
  // Without view_stock_valuation the pivot counts quantities, never values.
  const measure = q.measure === 'value' && !canSeeMoney(req) ? 'quantity' : (q.measure as PivotMeasure | undefined);
  return {
    warehouse_id: q.warehouse_id || undefined, product_id: q.product_id || undefined, category_id: q.category_id || undefined,
    search: q.search?.trim() || undefined, from: q.from || undefined, to: q.to || undefined, at: q.at || undefined,
    group: (q.group as ValuationGroup | undefined) || undefined,
    rows: (q.rows as PivotDimension | undefined) || undefined, cols: (q.cols as PivotDimension | 'none' | undefined) || undefined, measure,
    direction: (q.direction as ReportQuery['direction']) || undefined, status: q.status || undefined,
    days: int(q.days, 'days', 7, 730), cover: int(q.cover, 'cover', 7, 3650), within: int(q.within, 'within', 0, 730),
  };
}

/**
 * Inventory reports (featureslist §2; Odoo Inventory -> Reporting, and more). One permission per
 * endpoint (rule 27): reading the reports, and exporting them. Values need view_stock_valuation.
 */
@Controller('inventory/reports')
@RequireModule('inventory')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class InventoryReportsController {
  constructor(private readonly reports: InventoryReportsService) {}

  /** ?warehouse_id=&category_id=&product_id=&search=&group=product|category|warehouse&at=YYYY-MM-DD */
  @Get('valuation')
  @RequirePermissions(R.view)
  async valuation(@Request() req: AuthenticatedRequest, @Query() q: Record<string, string | undefined>) {
    return hideReportMoney(req, await this.reports.valuation(catalogContext(req), parse(q, req)));
  }

  /** ?rows=&cols=&measure=quantity|value|count&from=&to=&warehouse_id=&product_id=&category_id=&direction= */
  @Get('moves')
  @RequirePermissions(R.view)
  async moves(@Request() req: AuthenticatedRequest, @Query() q: Record<string, string | undefined>) {
    return hideReportMoney(req, await this.reports.moves(catalogContext(req), parse(q, req)));
  }

  /** ?warehouse_id=&category_id=&product_id=&search= */
  @Get('aging')
  @RequirePermissions(R.view)
  async aging(@Request() req: AuthenticatedRequest, @Query() q: Record<string, string | undefined>) {
    return hideReportMoney(req, await this.reports.aging(catalogContext(req), parse(q, req)));
  }

  /** ?days=90&cover=180&status=dead|slow|moving&warehouse_id=&category_id=&search= */
  @Get('slow-movers')
  @RequirePermissions(R.view)
  async slowMovers(@Request() req: AuthenticatedRequest, @Query() q: Record<string, string | undefined>) {
    return hideReportMoney(req, await this.reports.slowMovers(catalogContext(req), parse(q, req)));
  }

  /** ?within=30&status=expired|week|month|later&warehouse_id=&product_id=&search= */
  @Get('expiring')
  @RequirePermissions(R.view)
  async expiring(@Request() req: AuthenticatedRequest, @Query() q: Record<string, string | undefined>) {
    return hideReportMoney(req, await this.reports.expiring(catalogContext(req), parse(q, req)));
  }

  /** ?from=&to=&warehouse_id=&product_id= (posted stocktakes) */
  @Get('stocktake-variance')
  @RequirePermissions(R.view)
  async stocktakeVariance(@Request() req: AuthenticatedRequest, @Query() q: Record<string, string | undefined>) {
    return hideReportMoney(req, await this.reports.stocktakeVariance(catalogContext(req), parse(q, req)));
  }

  /**
   * Standard costing: purchase price variances and revaluations (?from=&to=&warehouse_id=&product_id=&category_id=).
   * Every figure is money, so it needs view_stock_valuation as well.
   */
  @Get('cost-variances')
  @RequirePermissions(R.view)
  async costVariances(@Request() req: AuthenticatedRequest, @Query() q: Record<string, string | undefined>) {
    if (!canSeeMoney(req)) throw new ForbiddenException('Cost variances show stock values; you need permission to see them');
    return this.reports.costVariances(catalogContext(req), parse(q, req));
  }

  /** /inventory/reports/<kind>/export.csv with the report's own filters. */
  @Get(':kind/export.csv')
  @RequirePermissions(R.export)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  async exportCsv(
    @Request() req: AuthenticatedRequest,
    @Param('kind') kind: string,
    @Query() q: Record<string, string | undefined>,
    @Res({ passthrough: true }) res: { setHeader(name: string, value: string): void },
  ) {
    if (!(REPORT_KINDS as readonly string[]).includes(kind)) throw new BadRequestException(`Unknown report: choose ${REPORT_KINDS.join(', ')}`);
    res.setHeader('Content-Disposition', `attachment; filename="inventory-${kind}.csv"`);
    return this.reports.exportCsv(catalogContext(req), kind, parse(q, req), canSeeMoney(req));
  }
}
