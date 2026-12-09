import { Controller, Get, Param, ParseUUIDPipe, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { STOCK_PERMISSIONS as S } from './inventory.permissions';
import { ForecastService } from './forecast.service';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Product forecast (featureslist §2): GET /inventory/products/:id/forecast (view_stock). */
@Controller('inventory/products')
@RequireModule('inventory')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class InventoryForecastController {
  constructor(private readonly forecast: ForecastService) {}

  @Get(':id/forecast')
  @RequirePermissions(S.view)
  getForecast(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('warehouse_id') warehouseId?: string,
    @Query('days') days?: string,
  ) {
    return this.forecast.productForecast(catalogContext(req), id, {
      warehouse_id: warehouseId && UUID.test(warehouseId) ? warehouseId : undefined,
      days: days ? Number(days) : undefined,
    });
  }
}
