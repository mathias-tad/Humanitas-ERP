import { Module, type OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DatabaseModule } from '../database/database.module';
import { Tenant } from '../auth/entities/tenant.entity';
import { ModuleHooksService } from '../../common/modules/module-hooks.service';
import { InventoryModule } from '../inventory/inventory.module';
import { PurchasingModule } from '../purchasing/purchasing.module';
import { InvoicingModule } from '../invoicing/invoicing.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PurchaseStockController } from './purchase-stock.controller';
import { PurchaseStockService } from './purchase-stock.service';
import { MtoPurchaseService } from './mto-purchase.service';
import { ConsignmentBillingService } from './consignment-billing.service';
import { registerPurchaseStockHooks } from './purchase-stock.hooks';

/**
 * Purchasing <-> Inventory bridge (featureslist §3; Odoo's purchase_stock). Built on both modules, so
 * neither imports the other (rule 30). It plugs into their hooks when the app starts; a tenant
 * without warehouses simply gets no receipts.
 *
 * Also hosts the MTO → RFQ bridge and the consignment → vendor bill bridge.
 */
@Module({
  imports: [DatabaseModule, TypeOrmModule.forFeature([Tenant]), InventoryModule, PurchasingModule, InvoicingModule, NotificationsModule],
  controllers: [PurchaseStockController],
  providers: [PurchaseStockService, MtoPurchaseService, ConsignmentBillingService],
})
export class PurchaseStockModule implements OnModuleInit {
  constructor(
    private readonly hooks: ModuleHooksService,
    private readonly bridge: PurchaseStockService,
    private readonly mto: MtoPurchaseService,
    private readonly billing: ConsignmentBillingService,
  ) {}

  onModuleInit(): void {
    registerPurchaseStockHooks(this.hooks, this.bridge, this.mto, this.billing);
  }
}
