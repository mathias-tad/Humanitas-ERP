import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DatabaseModule } from '../database/database.module';
import { Tenant } from '../auth/entities/tenant.entity';
import { ProductsModule } from '../products/products.module';
import { TaxClient } from '../invoicing/tax.client';
import {
  PosConfigController, PosPaymentMethodsController, PosCategoriesController,
  PosSessionsController, PosOrdersController, PosGatewayController,
  PosFloorsController, PosTablesController, PosReportsController, PosDenominationsController,
} from './pos.controller';
import { PosService } from './pos.service';
import { PosSessionService } from './pos-session.service';
import { PosOrderService } from './pos-order.service';
import { PosReportsService } from './pos-reports.service';
import { PosGatewayService } from './pos-gateway.service';
import { PosBridgesCron } from './pos-bridges.cron';

/**
 * Point of Sale (POS). Depends on Products (module map, rule 30) for the catalog; stock updates
 * come from the POS-Inventory bridge. Tax calculation uses the shared TaxClient (rules 8, 28)
 * so POS and Invoicing always agree on the figures.
 */
@Module({
  imports: [DatabaseModule, TypeOrmModule.forFeature([Tenant]), ProductsModule],
  controllers: [
    PosConfigController, PosPaymentMethodsController, PosCategoriesController,
    PosSessionsController, PosOrdersController, PosGatewayController,
    PosFloorsController, PosTablesController, PosReportsController, PosDenominationsController,
  ],
  providers: [PosService, PosSessionService, PosOrderService, PosReportsService, PosGatewayService, TaxClient, PosBridgesCron],
  exports: [PosService, PosSessionService, PosOrderService, PosReportsService, PosGatewayService],
})
export class PosModule {}
