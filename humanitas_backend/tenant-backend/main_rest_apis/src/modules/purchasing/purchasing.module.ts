import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DatabaseModule } from '../database/database.module';
import { ApprovalsModule } from '../approvals/approvals.module';
import { Tenant } from '../auth/entities/tenant.entity';
import {
  PurchaseOrdersController, PurchaseSettingsController, VendorPricesController, LandedCostsController,
  PurchaseRequisitionsController, PurchaseAgreementsController, PurchaseReturnsController,
  VendorDirectoryController, PurchasingReportsController,
} from './purchasing.controller';
import { PurchaseOrdersService } from './purchasing.service';
import { PurchaseAlternativesService } from './purchasing-alternatives.service';
import { PurchaseRequisitionsService } from './purchase-requisitions.service';
import { VendorPricesService } from './vendor-prices.service';
import { LandedCostsService } from './landed-costs.service';
import { PurchaseAgreementsService } from './purchase-agreements.service';
import { PurchaseReturnsService } from './purchase-returns.service';
import { VendorScorecardsService } from './vendor-scorecards.service';
import { PurchasingReportsService } from './purchasing-reports.service';
import { ValuationClient } from '../inventory/valuation-client';

/**
 * Purchasing (featureslist §3; Odoo Purchase): requests for quotation, purchase orders, vendor price
 * lists, purchase requisitions. Builds on Products and Contacts (module map, rule 30); receipts come
 * from the Purchasing <-> Inventory bridge (PurchaseStockModule).
 */
@Module({
  imports: [DatabaseModule, TypeOrmModule.forFeature([Tenant]), ApprovalsModule],
  controllers: [
    PurchaseOrdersController, PurchaseSettingsController, VendorPricesController, LandedCostsController,
    PurchaseRequisitionsController, PurchaseAgreementsController, PurchaseReturnsController,
    VendorDirectoryController, PurchasingReportsController,
  ],
  providers: [
    PurchaseOrdersService, PurchaseAlternativesService, PurchaseRequisitionsService, VendorPricesService,
    LandedCostsService, PurchaseAgreementsService, PurchaseReturnsService, VendorScorecardsService,
    PurchasingReportsService, ValuationClient,
  ],
  exports: [PurchaseOrdersService, PurchaseRequisitionsService, PurchaseAgreementsService],
})
export class PurchasingModule {}
