import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Request, UseGuards } from '@nestjs/common';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { VENDOR_BILL_PERMISSIONS } from '../invoicing/invoicing.permissions';
import { PurchaseInvoicingService } from './purchase-invoicing.service';

export class CreateOrderBillDto {
  /** The vendor's invoice number, when it is known already. */
  @IsOptional() @IsString() @MaxLength(100)
  vendor_reference?: string;
}

/** An order's vendor bills (Purchasing <-> Invoicing bridge). Gated on Invoicing. */
@Controller('purchasing/orders/:id/bills')
@RequireModule('invoicing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class PurchaseOrderBillsController {
  constructor(private readonly bridge: PurchaseInvoicingService) {}

  @Get()
  @RequirePermissions(VENDOR_BILL_PERMISSIONS.view)
  list(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.bridge.forOrder(catalogContext(req), id);
  }

  @Post()
  @RequirePermissions(VENDOR_BILL_PERMISSIONS.create)
  create(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateOrderBillDto) {
    return this.bridge.createBill(catalogContext(req), id, dto.vendor_reference);
  }
}

/** A bill's 3-way match with its purchase order and receipts. Gated on Purchasing. */
@Controller('invoicing/bills/:id/purchase-match')
@RequireModule('purchasing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class BillPurchaseMatchController {
  constructor(private readonly bridge: PurchaseInvoicingService) {}

  @Get()
  @RequirePermissions(VENDOR_BILL_PERMISSIONS.view)
  match(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.bridge.matchForBill(catalogContext(req), id);
  }
}
