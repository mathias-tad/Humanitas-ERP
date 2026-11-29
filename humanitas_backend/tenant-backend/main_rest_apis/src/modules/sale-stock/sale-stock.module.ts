import { Module, type OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DatabaseModule } from '../database/database.module';
import { Tenant } from '../auth/entities/tenant.entity';
import { ModuleHooksService } from '../../common/modules/module-hooks.service';
import { InventoryModule } from '../inventory/inventory.module';
import { SalesModule } from '../sales/sales.module';
import { SaleStockController } from './sale-stock.controller';
import { SaleStockService } from './sale-stock.service';
import { registerSaleStockHooks } from './sale-stock.hooks';

/**
 * Sales <-> Inventory bridge (featureslist §28; Odoo's sale_stock). Built on both modules, so
 * neither imports the other (rule 30). It plugs into their hooks when the app starts; a tenant
 * without warehouses simply gets no deliveries.
 */
@Module({
  imports: [DatabaseModule, TypeOrmModule.forFeature([Tenant]), InventoryModule, SalesModule],
  controllers: [SaleStockController],
  providers: [SaleStockService],
})
export class SaleStockModule implements OnModuleInit {
  constructor(private readonly hooks: ModuleHooksService, private readonly saleStock: SaleStockService) {}

  onModuleInit(): void {
    registerSaleStockHooks(this.hooks, this.saleStock);
  }
}
