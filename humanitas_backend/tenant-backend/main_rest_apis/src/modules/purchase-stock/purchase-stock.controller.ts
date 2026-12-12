import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Request, UseGuards } from '@nestjs/common';
import { IsOptional, IsUUID } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { PURCHASE_PERMISSIONS } from '../purchasing/purchasing.permissions';
import { TRANSFER_PERMISSIONS } from '../inventory/inventory.permissions';
import { PurchaseStockService } from './purchase-stock.service';

export class CreateOrderReceiptDto {
  /** Empty = the order's warehouse, else the company's first. */
  @IsOptional() @IsUUID()
  warehouse_id?: string;
}

/** An order's receipts (Purchasing <-> Inventory bridge). Gated on Inventory. */
@Controller('purchasing/orders/:id/receipts')
@RequireModule('inventory')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class PurchaseStockController {
  constructor(private readonly bridge: PurchaseStockService) {}

  @Get()
  @RequirePermissions(PURCHASE_PERMISSIONS.view)
  list(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.bridge.forOrder(catalogContext(req), id);
  }

  @Post()
  @RequirePermissions(TRANSFER_PERMISSIONS.create)
  create(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateOrderReceiptDto) {
    return this.bridge.createForOrder(catalogContext(req), id, dto.warehouse_id);
  }
}
