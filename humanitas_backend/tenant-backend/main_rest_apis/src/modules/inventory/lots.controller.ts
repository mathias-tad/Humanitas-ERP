import { BadRequestException, Body, Controller, Get, Header, Param, ParseUUIDPipe, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { LOT_PERMISSIONS as L, STOCK_PERMISSIONS, TRACKING_PERMISSIONS, TRANSFER_PERMISSIONS } from './inventory.permissions';
import { LotsService, type ListLotsQuery } from './lots.service';
import {
  CreateLotDto, GenerateSerialsDto, LotQualityDto, RecallLotDto, ResolveLotDto, SplitMoveLotsDto, UpdateLotDto, UpdateTrackingDto,
} from './lots.dto';

const canSeeMoney = (req: AuthenticatedRequest) => {
  const u = req.user;
  if (!u) return false;
  if (u.role === 'owner' || u.role === 'admin') return true;
  const perms = u.permissions ?? [];
  return perms.includes('*') || perms.includes(STOCK_PERMISSIONS.viewValuation);
};

const MONEY = ['stock_value', 'unit_cost'] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Drops stock values for people without view_stock_valuation (quantities stay). */
export function hideLotMoney<T>(req: AuthenticatedRequest, result: T): T {
  if (canSeeMoney(req)) return result;
  const strip = (row: unknown): unknown => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) return row;
    const out = { ...(row as Record<string, unknown>) };
    for (const k of MONEY) delete out[k];
    for (const k of ['data', 'stock', 'created']) if (Array.isArray(out[k])) out[k] = (out[k] as unknown[]).map(strip);
    return out;
  };
  return strip(result) as T;
}

/** The list filters, with ids checked (a bad id is a 400, never a SQL error). */
const listQuery = (q: Record<string, string | undefined>): ListLotsQuery => {
  for (const k of ['product_id', 'warehouse_id']) if (q[k] && !UUID.test(q[k] as string)) throw new BadRequestException(`${k} must be a UUID`);
  return {
    product_id: q.product_id || undefined,
    warehouse_id: q.warehouse_id || undefined,
    status: q.status || undefined,
    kind: q.kind === 'lot' || q.kind === 'serial' ? q.kind : undefined,
    search: q.search || undefined,
    page: q.page ? Number(q.page) : undefined,
    limit: q.limit ? Number(q.limit) : undefined,
  };
};

/**
 * Lots and serial numbers (featureslist §2). One permission per endpoint (rule 27): looking up,
 * creating, editing, quarantining and recalling are separate, and recall is admin-only by default.
 */
@Controller('inventory/lots')
@RequireModule('inventory')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class InventoryLotsController {
  constructor(private readonly lots: LotsService) {}

  /** ?status=expired|expiring|remove|quarantined|recalled|rejected|in_stock|empty&product_id=&warehouse_id=&kind=&search= */
  @Get()
  @RequirePermissions(L.view)
  async list(
    @Request() req: AuthenticatedRequest,
    @Query('status') status?: string,
    @Query('product_id') productId?: string,
    @Query('warehouse_id') warehouseId?: string,
    @Query('kind') kind?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const q = listQuery({ status, product_id: productId, warehouse_id: warehouseId, kind, search, page, limit });
    return hideLotMoney(req, await this.lots.list(catalogContext(req), q));
  }

  @Get('export.csv')
  @RequirePermissions(L.export)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="lots.csv"')
  exportCsv(
    @Request() req: AuthenticatedRequest,
    @Query('status') status?: string,
    @Query('product_id') productId?: string,
    @Query('warehouse_id') warehouseId?: string,
    @Query('kind') kind?: string,
    @Query('search') search?: string,
  ) {
    const q = listQuery({ status, product_id: productId, warehouse_id: warehouseId, kind, search });
    return this.lots.exportCsv(catalogContext(req), q, canSeeMoney(req));
  }

  /** ?product_id=&warehouse_id=|location_id=&quantity= — the lots and bins to pick, by FEFO/FIFO/LIFO. */
  @Get('suggest')
  @RequirePermissions(L.view)
  suggest(
    @Request() req: AuthenticatedRequest,
    @Query('product_id', ParseUUIDPipe) productId: string,
    @Query('quantity') quantity: string,
    @Query('warehouse_id') warehouseId?: string,
    @Query('location_id') locationId?: string,
  ) {
    const qty = Number(quantity);
    if (!Number.isFinite(qty) || qty <= 0) throw new BadRequestException('quantity must be greater than zero');
    for (const v of [warehouseId, locationId]) if (v && !UUID.test(v)) throw new BadRequestException('warehouse_id and location_id must be UUIDs');
    return this.lots.suggest(catalogContext(req), { product_id: productId, quantity: qty, warehouse_id: warehouseId || undefined, location_id: locationId || undefined });
  }

  @Get(':id')
  @RequirePermissions(L.view)
  async get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return hideLotMoney(req, await this.lots.get(catalogContext(req), id));
  }

  /** Where the lot came from, where it went and where it still is. */
  @Get(':id/trace')
  @RequirePermissions(L.view)
  async trace(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return hideLotMoney(req, await this.lots.trace(catalogContext(req), id));
  }

  @Post()
  @RequirePermissions(L.create)
  async create(@Request() req: AuthenticatedRequest, @Body() dto: CreateLotDto) {
    return hideLotMoney(req, await this.lots.create(catalogContext(req), dto));
  }

  /** Find a lot by its number on a product; with create=true a missing number is created (receiving). */
  @Post('resolve')
  @RequirePermissions(L.create)
  resolve(@Request() req: AuthenticatedRequest, @Body() dto: ResolveLotDto) {
    return this.lots.resolve(catalogContext(req), dto);
  }

  @Post('generate')
  @RequirePermissions(L.create)
  async generate(@Request() req: AuthenticatedRequest, @Body() dto: GenerateSerialsDto) {
    return hideLotMoney(req, await this.lots.generateSerials(catalogContext(req), dto));
  }

  @Patch(':id')
  @RequirePermissions(L.edit)
  async update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateLotDto) {
    return hideLotMoney(req, await this.lots.update(catalogContext(req), id, dto));
  }

  /** Quarantine, release or reject. */
  @Post(':id/quality')
  @RequirePermissions(L.quarantine)
  async quality(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: LotQualityDto) {
    return hideLotMoney(req, await this.lots.setQuality(catalogContext(req), id, dto));
  }

  @Post(':id/recall')
  @RequirePermissions(L.recall)
  async recall(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RecallLotDto) {
    return hideLotMoney(req, await this.lots.recall(catalogContext(req), id, dto));
  }

  @Post(':id/end-recall')
  @RequirePermissions(L.recall)
  async endRecall(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RecallLotDto) {
    return hideLotMoney(req, await this.lots.endRecall(catalogContext(req), id, dto));
  }
}

/** A product's tracking and expiry settings (Odoo's product Inventory tab). */
@Controller('inventory/tracking')
@RequireModule('inventory')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class InventoryTrackingController {
  constructor(private readonly lots: LotsService) {}

  @Get(':productId')
  @RequirePermissions(STOCK_PERMISSIONS.view)
  get(@Request() req: AuthenticatedRequest, @Param('productId', ParseUUIDPipe) productId: string) {
    return this.lots.tracking(catalogContext(req), productId);
  }

  @Patch(':productId')
  @RequirePermissions(TRACKING_PERMISSIONS.edit)
  update(@Request() req: AuthenticatedRequest, @Param('productId', ParseUUIDPipe) productId: string, @Body() dto: UpdateTrackingDto) {
    return this.lots.updateTracking(catalogContext(req), productId, dto);
  }
}

/** Lot lines on transfers: split a line into lots or serials, and assign lots first-expiry-first-out. */
@Controller('inventory/transfers')
@RequireModule('inventory')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class InventoryTransferLotsController {
  constructor(private readonly lots: LotsService) {}

  @Post(':id/moves/:moveId/lots')
  @RequirePermissions(TRANSFER_PERMISSIONS.edit)
  split(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('moveId', ParseUUIDPipe) moveId: string,
    @Body() dto: SplitMoveLotsDto,
  ) {
    return this.lots.splitMove(catalogContext(req), id, moveId, dto);
  }

  @Post(':id/assign-lots')
  @RequirePermissions(TRANSFER_PERMISSIONS.edit)
  assign(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.lots.assignLots(catalogContext(req), id);
  }
}
