import { BadRequestException, Body, Controller, Get, Header, Param, ParseUUIDPipe, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { SCRAP_PERMISSIONS as S, STOCK_PERMISSIONS } from './inventory.permissions';
import { ScrapService, type ListScrapQuery } from './scrap.service';
import { CreateScrapDto, ReverseScrapDto, ScrapExpiredDto } from './scrap.dto';
import { SCRAP_REASONS } from './scrap.rules';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const canSeeMoney = (req: AuthenticatedRequest) => {
  const u = req.user;
  if (!u) return false;
  if (u.role === 'owner' || u.role === 'admin') return true;
  const perms = u.permissions ?? [];
  return perms.includes('*') || perms.includes(STOCK_PERMISSIONS.viewValuation);
};

const MONEY = ['unit_cost', 'value'] as const;

/** Drops costs and values for people without view_stock_valuation (quantities stay). */
export function hideScrapMoney<T>(req: AuthenticatedRequest, result: T): T {
  if (canSeeMoney(req)) return result;
  const strip = (row: unknown): unknown => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) return row;
    const out = { ...(row as Record<string, unknown>) };
    for (const k of MONEY) delete out[k];
    for (const k of ['data', 'by_reason', 'by_product', 'by_month']) if (Array.isArray(out[k])) out[k] = (out[k] as unknown[]).map(strip);
    if (out.totals && typeof out.totals === 'object') out.totals = strip(out.totals);
    return out;
  };
  return strip(result) as T;
}

const query = (q: Record<string, string | undefined>): ListScrapQuery => {
  for (const k of ['warehouse_id', 'product_id']) if (q[k] && !UUID.test(q[k] as string)) throw new BadRequestException(`${k} must be a UUID`);
  for (const k of ['from', 'to']) if (q[k] && !DAY.test(q[k] as string)) throw new BadRequestException(`${k} must be a date (YYYY-MM-DD)`);
  if (q.reason && !(SCRAP_REASONS as readonly string[]).includes(q.reason)) throw new BadRequestException(`reason must be one of ${SCRAP_REASONS.join(', ')}`);
  return {
    warehouse_id: q.warehouse_id || undefined, product_id: q.product_id || undefined, reason: q.reason || undefined,
    from: q.from || undefined, to: q.to || undefined, search: q.search || undefined,
    page: q.page ? Number(q.page) : undefined, limit: q.limit ? Number(q.limit) : undefined,
  };
};

/**
 * Scrap (featureslist §2). One permission per endpoint (rule 27); undoing a scrap is its own
 * permission (admin-only by default) because it puts stock back.
 */
@Controller('inventory/scrap')
@RequireModule('inventory')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class InventoryScrapController {
  constructor(private readonly scrap: ScrapService) {}

  /** ?warehouse_id=&product_id=&reason=&from=&to=&search= */
  @Get()
  @RequirePermissions(S.view)
  async list(
    @Request() req: AuthenticatedRequest,
    @Query('warehouse_id') warehouseId?: string,
    @Query('product_id') productId?: string,
    @Query('reason') reason?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const q = query({ warehouse_id: warehouseId, product_id: productId, reason, from, to, search, page, limit });
    return hideScrapMoney(req, await this.scrap.list(catalogContext(req), q));
  }

  /** Totals by reason, product and month (undone scraps left out). */
  @Get('report')
  @RequirePermissions(S.view)
  async report(
    @Request() req: AuthenticatedRequest,
    @Query('warehouse_id') warehouseId?: string,
    @Query('product_id') productId?: string,
    @Query('reason') reason?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const q = query({ warehouse_id: warehouseId, product_id: productId, reason, from, to });
    return hideScrapMoney(req, await this.scrap.report(catalogContext(req), q));
  }

  @Get('export.csv')
  @RequirePermissions(S.export)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="scrap.csv"')
  exportCsv(
    @Request() req: AuthenticatedRequest,
    @Query('warehouse_id') warehouseId?: string,
    @Query('product_id') productId?: string,
    @Query('reason') reason?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('search') search?: string,
  ) {
    const q = query({ warehouse_id: warehouseId, product_id: productId, reason, from, to, search });
    return this.scrap.exportCsv(catalogContext(req), q, canSeeMoney(req));
  }

  @Post()
  @RequirePermissions(S.create)
  async create(@Request() req: AuthenticatedRequest, @Body() dto: CreateScrapDto) {
    return hideScrapMoney(req, await this.scrap.create(catalogContext(req), dto));
  }

  /** Scrap every expired lot held in a warehouse. */
  @Post('expired')
  @RequirePermissions(S.create)
  async expired(@Request() req: AuthenticatedRequest, @Body() dto: ScrapExpiredDto) {
    return hideScrapMoney(req, await this.scrap.scrapExpired(catalogContext(req), dto));
  }

  @Post(':id/reverse')
  @RequirePermissions(S.reverse)
  async reverse(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReverseScrapDto) {
    return hideScrapMoney(req, await this.scrap.reverse(catalogContext(req), id, dto));
  }
}
