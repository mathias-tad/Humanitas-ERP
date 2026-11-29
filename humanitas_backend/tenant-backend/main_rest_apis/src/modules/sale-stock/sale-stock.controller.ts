import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Request, UseGuards } from '@nestjs/common';
import { IsOptional, IsUUID } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { ORDER_PERMISSIONS } from '../sales/sales.permissions';
import { TRANSFER_PERMISSIONS } from '../inventory/inventory.permissions';
import { SaleStockService } from './sale-stock.service';

export class CreateOrderDeliveryDto {
  /** Empty = the order's company warehouse. */
  @IsOptional() @IsUUID()
  warehouse_id?: string;
}

/**
 * An order's deliveries (Sales <-> Inventory bridge). Gated on Inventory: a tenant without it has
 * no deliveries, and the order screen does not show the panel (its slot needs both modules).
 */
@Controller('sales/orders/:id/deliveries')
@RequireModule('inventory')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class SaleStockController {
  constructor(private readonly saleStock: SaleStockService) {}

  @Get()
  @RequirePermissions(ORDER_PERMISSIONS.view)
  list(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.saleStock.forOrder(catalogContext(req), id);
  }

  @Post()
  @RequirePermissions(TRANSFER_PERMISSIONS.create)
  create(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateOrderDeliveryDto) {
    return this.saleStock.createForOrder(catalogContext(req), id, dto.warehouse_id);
  }
}
