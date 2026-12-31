import { BadRequestException, Body, Controller, Delete, Get, Header, Param, ParseUUIDPipe, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { REPLENISHMENT_PERMISSIONS as R, STOCK_PERMISSIONS } from './inventory.permissions';
import { ReplenishmentService, type ListRulesQuery } from './replenishment.service';
import { CreateReorderRuleDto, OrderReplenishmentDto, SnoozeRuleDto, UpdateReorderRuleDto } from './replenishment.dto';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FILTERS = ['to_order', 'all', 'snoozed', 'auto', 'manual'];

const canSeeMoney = (req: AuthenticatedRequest) => {
  const u = req.user;
  if (!u) return false;
  if (u.role === 'owner' || u.role === 'admin') return true;
  const perms = u.permissions ?? [];
  return perms.includes('*') || perms.includes(STOCK_PERMISSIONS.viewValuation);
};

/** Drops the product cost for people without view_stock_valuation. */
export function hideRuleMoney<T>(req: AuthenticatedRequest, result: T): T {
  if (canSeeMoney(req)) return result;
  const strip = (row: unknown): unknown => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) return row;
    const out = { ...(row as Record<string, unknown>) };
    delete out.cost_price;
    if (Array.isArray(out.data)) out.data = out.data.map(strip);
    return out;
  };
  return strip(result) as T;
}

const query = (q: Record<string, string | undefined>): ListRulesQuery => {
  for (const k of ['warehouse_id', 'product_id']) if (q[k] && !UUID.test(q[k] as string)) throw new BadRequestException(`${k} must be a UUID`);
  if (q.filter && !FILTERS.includes(q.filter)) throw new BadRequestException(`filter must be one of ${FILTERS.join(', ')}`);
  return {
    warehouse_id: q.warehouse_id || undefined,
    product_id: q.product_id || undefined,
    filter: q.filter || undefined,
    search: q.search || undefined,
    page: q.page ? Number(q.page) : undefined,
    limit: q.limit ? Number(q.limit) : undefined,
  };
};

/**
 * Replenishment (featureslist §2): reordering rules, the forecast and what to order, and Order.
 * One permission per endpoint (rule 27); ordering is its own permission because it creates
 * receipts and transfers.
 */
@Controller('inventory/replenishment')
@RequireModule('inventory')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class InventoryReplenishmentController {
  constructor(private readonly replenishment: ReplenishmentService) {}

  /** ?filter=to_order|all|snoozed|auto|manual&warehouse_id=&product_id=&search= */
  @Get()
  @RequirePermissions(R.view)
  async list(
    @Request() req: AuthenticatedRequest,
    @Query('filter') filter?: string,
    @Query('warehouse_id') warehouseId?: string,
    @Query('product_id') productId?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const q = query({ filter, warehouse_id: warehouseId, product_id: productId, search, page, limit });
    return hideRuleMoney(req, await this.replenishment.list(catalogContext(req), q));
  }

  @Get('reorder-list.csv')
  @RequirePermissions(R.export)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="reorder-list.csv"')
  reorderListCsv(@Request() req: AuthenticatedRequest, @Query('warehouse_id') warehouseId?: string) {
    if (warehouseId && !UUID.test(warehouseId)) throw new BadRequestException('warehouse_id must be a UUID');
    return this.replenishment.reorderListCsv(catalogContext(req), warehouseId || undefined);
  }

  @Get('export.csv')
  @RequirePermissions(R.export)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="replenishment.csv"')
  exportCsv(
    @Request() req: AuthenticatedRequest,
    @Query('filter') filter?: string,
    @Query('warehouse_id') warehouseId?: string,
    @Query('search') search?: string,
  ) {
    return this.replenishment.exportCsv(catalogContext(req), query({ filter, warehouse_id: warehouseId, search }));
  }

  /** Products promised beyond their stock in a warehouse that has no rule for them. */
  @Get('suggestions')
  @RequirePermissions(R.view)
  suggestions(@Request() req: AuthenticatedRequest, @Query('warehouse_id') warehouseId?: string) {
    if (warehouseId && !UUID.test(warehouseId)) throw new BadRequestException('warehouse_id must be a UUID');
    return this.replenishment.suggestions(catalogContext(req), warehouseId || undefined);
  }

  /** On hand, incoming, outgoing and forecast of a product per warehouse, with the open transfers. */
  @Get('forecast/:productId')
  @RequirePermissions(R.view)
  forecast(@Request() req: AuthenticatedRequest, @Param('productId', ParseUUIDPipe) productId: string) {
    return this.replenishment.forecast(catalogContext(req), productId);
  }

  @Get(':id')
  @RequirePermissions(R.view)
  async get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return hideRuleMoney(req, await this.replenishment.get(catalogContext(req), id));
  }

  @Post()
  @RequirePermissions(R.create)
  async create(@Request() req: AuthenticatedRequest, @Body() dto: CreateReorderRuleDto) {
    return hideRuleMoney(req, await this.replenishment.create(catalogContext(req), dto));
  }

  /** Order the chosen rules now: one draft receipt or internal transfer per warehouse, route and supplier. */
  @Post('order')
  @RequirePermissions(R.order)
  order(@Request() req: AuthenticatedRequest, @Body() dto: OrderReplenishmentDto) {
    return this.replenishment.order(catalogContext(req), dto);
  }

  /** Order every rule that needs it (optionally in one warehouse). */
  @Post('run')
  @RequirePermissions(R.order)
  run(@Request() req: AuthenticatedRequest, @Query('warehouse_id') warehouseId?: string) {
    if (warehouseId && !UUID.test(warehouseId)) throw new BadRequestException('warehouse_id must be a UUID');
    return this.replenishment.run(catalogContext(req), warehouseId || undefined);
  }

  @Patch(':id')
  @RequirePermissions(R.edit)
  async update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateReorderRuleDto) {
    return hideRuleMoney(req, await this.replenishment.update(catalogContext(req), id, dto));
  }

  @Post(':id/snooze')
  @RequirePermissions(R.edit)
  async snooze(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SnoozeRuleDto) {
    return hideRuleMoney(req, await this.replenishment.snooze(catalogContext(req), id, dto));
  }

  @Delete(':id')
  @RequirePermissions(R.delete)
  remove(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.replenishment.remove(catalogContext(req), id);
  }
}
