import { Module, type OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DatabaseModule } from '../database/database.module';
import { Tenant } from '../auth/entities/tenant.entity';
import { ModuleHooksService } from '../../common/modules/module-hooks.service';
import { InventoryModule } from '../inventory/inventory.module';
import { PurchasingModule } from '../purchasing/purchasing.module';
import { PurchaseStockController } from './purchase-stock.controller';
import { PurchaseStockService } from './purchase-stock.service';
import { registerPurchaseStockHooks } from './purchase-stock.hooks';

/**
 * Purchasing <-> Inventory bridge (featureslist §3; Odoo's purchase_stock). Built on both modules, so
 * neither imports the other (rule 30). It plugs into their hooks when the app starts; a tenant
 * without warehouses simply gets no receipts.
 */
@Module({
  imports: [DatabaseModule, TypeOrmModule.forFeature([Tenant]), InventoryModule, PurchasingModule],
  controllers: [PurchaseStockController],
  providers: [PurchaseStockService],
})
export class PurchaseStockModule implements OnModuleInit {
  constructor(private readonly hooks: ModuleHooksService, private readonly bridge: PurchaseStockService) {}

  onModuleInit(): void {
    registerPurchaseStockHooks(this.hooks, this.bridge);
  }
}
