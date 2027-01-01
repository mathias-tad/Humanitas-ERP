import { BadRequestException, Body, Controller, Delete, Get, Header, Param, ParseUUIDPipe, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { STOCK_ROUTE_PERMISSIONS as R, CONSIGNMENT_PERMISSIONS as C } from './inventory.permissions';
import { StockRoutesService, type ListRoutesQuery } from './stock-routes.service';
import { CreateStockRouteDto, UpdateStockRouteDto, ConsumeConsignmentDto } from './stock-routes.dto';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ROUTE_TYPES = ['buy', 'make_to_order', 'dropship', 'consignment'];

const query = (q: Record<string, string | undefined>): ListRoutesQuery => {
  for (const k of ['product_id', 'warehouse_id']) if (q[k] && !UUID.test(q[k] as string)) throw new BadRequestException(`${k} must be a UUID`);
  if (q.route_type && !ROUTE_TYPES.includes(q.route_type)) throw new BadRequestException(`route_type must be one of ${ROUTE_TYPES.join(', ')}`);
  return {
    product_id: q.product_id || undefined,
    warehouse_id: q.warehouse_id || undefined,
    route_type: q.route_type || undefined,
    search: q.search || undefined,
    page: q.page ? Number(q.page) : undefined,
    limit: q.limit ? Number(q.limit) : undefined,
  };
};

@Controller('inventory/stock-routes')
@RequireModule('inventory')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class InventoryStockRoutesController {
  constructor(private readonly stockRoutes: StockRoutesService) {}

  @Get()
  @RequirePermissions(R.view)
  list(
    @Request() req: AuthenticatedRequest,
    @Query('product_id') productId?: string,
    @Query('warehouse_id') warehouseId?: string,
    @Query('route_type') routeType?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.stockRoutes.list(catalogContext(req), query({ product_id: productId, warehouse_id: warehouseId, route_type: routeType, search, page, limit }));
  }

  @Get('product/:productId')
  @RequirePermissions(R.view)
  routesForProduct(@Request() req: AuthenticatedRequest, @Param('productId', ParseUUIDPipe) productId: string) {
    return this.stockRoutes.routesForProduct(catalogContext(req), productId);
  }

  @Get(':id')
  @RequirePermissions(R.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.stockRoutes.get(catalogContext(req), id);
  }

  @Post()
  @RequirePermissions(R.create)
  create(@Request() req: AuthenticatedRequest, @Body() dto: CreateStockRouteDto) {
    return this.stockRoutes.create(catalogContext(req), dto);
  }

  @Patch(':id')
  @RequirePermissions(R.edit)
  update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateStockRouteDto) {
    return this.stockRoutes.update(catalogContext(req), id, dto);
  }

  @Delete(':id')
  @RequirePermissions(R.delete)
  remove(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.stockRoutes.remove(catalogContext(req), id);
  }
}

@Controller('inventory/consignment')
@RequireModule('inventory')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class InventoryConsignmentController {
  constructor(private readonly stockRoutes: StockRoutesService) {}

  @Get()
  @RequirePermissions(C.view)
  list(
    @Request() req: AuthenticatedRequest,
    @Query('warehouse_id') warehouseId?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    if (warehouseId && !UUID.test(warehouseId)) throw new BadRequestException('warehouse_id must be a UUID');
    return this.stockRoutes.consignmentStock(catalogContext(req), {
      warehouse_id: warehouseId || undefined, search: search || undefined,
      page: page ? Number(page) : undefined, limit: limit ? Number(limit) : undefined,
    });
  }

  @Get('export.csv')
  @RequirePermissions(C.export)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="consignment-stock.csv"')
  exportCsv(
    @Request() req: AuthenticatedRequest,
    @Query('warehouse_id') warehouseId?: string,
    @Query('search') search?: string,
  ) {
    if (warehouseId && !UUID.test(warehouseId)) throw new BadRequestException('warehouse_id must be a UUID');
    return this.stockRoutes.consignmentCsv(catalogContext(req), { warehouse_id: warehouseId || undefined, search: search || undefined });
  }

  @Get('to-bill')
  @RequirePermissions(C.view)
  toBill(
    @Request() req: AuthenticatedRequest,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.stockRoutes.consignmentToBill(catalogContext(req), {
      search: search || undefined,
      page: page ? Number(page) : undefined, limit: limit ? Number(limit) : undefined,
    });
  }

  /** Puts consumed stock that is not on a bill yet (e.g. the bill could not be made at the time) on the vendors' draft bills. */
  @Post('to-bill/bill')
  @RequirePermissions(C.consume)
  billPending(@Request() req: AuthenticatedRequest) {
    return this.stockRoutes.billPendingConsignment(catalogContext(req));
  }

  @Post('consume')
  @RequirePermissions(C.consume)
  consume(@Request() req: AuthenticatedRequest, @Body() dto: ConsumeConsignmentDto) {
    return this.stockRoutes.consumeConsignment(catalogContext(req), dto);
  }

  @Post(':id/reverse')
  @RequirePermissions(C.consume)
  reverse(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.stockRoutes.reverseConsignment(catalogContext(req), id);
  }
}
