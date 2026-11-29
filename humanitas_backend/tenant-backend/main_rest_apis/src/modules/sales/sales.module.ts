import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DatabaseModule } from '../database/database.module';
import { Tenant } from '../auth/entities/tenant.entity';
import { ProductsModule } from '../products/products.module';
import { SalesOrdersController, SalesSettingsController } from './sales.controller';
import { SalesOrdersService } from './sales.service';
import { SalesTaxClient } from './sales-tax.client';

/**
 * Sales (featureslist §4). Depends on Products and Contacts only (module map, rule 30): it prices
 * lines on Products' price lists and sells to Contacts' customers. Deliveries come from the
 * Sales-Inventory bridge (modules/sale-stock), which answers the `sale.*` hooks; Sales never
 * imports Inventory. ActivityTimelineService and ModuleHooksService come from global modules.
 */
@Module({
  imports: [DatabaseModule, TypeOrmModule.forFeature([Tenant]), ProductsModule],
  controllers: [SalesOrdersController, SalesSettingsController],
  providers: [SalesOrdersService, SalesTaxClient],
  exports: [SalesOrdersService],
})
export class SalesModule {}
