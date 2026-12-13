import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DatabaseModule } from '../database/database.module';
import { Tenant } from '../auth/entities/tenant.entity';
import { PurchaseOrdersController, PurchaseSettingsController, VendorPricesController } from './purchasing.controller';
import { PurchaseOrdersService } from './purchasing.service';
import { PurchaseAlternativesService } from './purchasing-alternatives.service';
import { VendorPricesService } from './vendor-prices.service';

/**
 * Purchasing (featureslist §3; Odoo Purchase): requests for quotation, purchase orders, vendor price
 * lists. Builds on Products and Contacts (module map, rule 30); receipts come from the
 * Purchasing <-> Inventory bridge (PurchaseStockModule).
 */
@Module({
  imports: [DatabaseModule, TypeOrmModule.forFeature([Tenant])],
  controllers: [PurchaseOrdersController, PurchaseSettingsController, VendorPricesController],
  providers: [PurchaseOrdersService, PurchaseAlternativesService, VendorPricesService],
  exports: [PurchaseOrdersService],
})
export class PurchasingModule {}
