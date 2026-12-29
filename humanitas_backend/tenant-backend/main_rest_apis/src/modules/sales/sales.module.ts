import { forwardRef, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DatabaseModule } from '../database/database.module';
import { Tenant } from '../auth/entities/tenant.entity';
import { ProductsModule } from '../products/products.module';
import { InvoicingModule } from '../invoicing/invoicing.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { SalesOrdersController, SalesSettingsController } from './sales.controller';
import { SalesReportsController } from './sales-reports.controller';
import { SalesCommissionsController } from './sales-commissions.controller';
import { SalesTemplatesController } from './sales-templates.controller';
import { SubscriptionsController, SubscriptionPlansController } from './subscriptions.controller';
import { SalesReturnsController } from './sales-returns.controller';
import { SalesCarriersController, SalesDeliveryCarrierController } from './sales-carriers.controller';
import { SalesPortalController, PortalController } from './sales-portal.controller';
import { SalesTaxRulesController } from './sales-tax-rules.controller';
import { SalesPhoneOrdersController } from './sales-phone-orders.controller';
import { SalesFxController } from './sales-fx.controller';
import { SalesOrdersService } from './sales.service';
import { SalesTaxClient } from './sales-tax.client';
import { SalesInvoicingService } from './sales-invoicing.service';
import { SalesReportsService } from './sales-reports.service';
import { SalesCommissionsService } from './sales-commissions.service';
import { SalesTemplatesService } from './sales-templates.service';
import { SubscriptionsService } from './subscriptions.service';
import { SubscriptionsScheduler } from './subscriptions.scheduler';
import { SalesReturnsService } from './sales-returns.service';
import { SalesCarriersService } from './sales-carriers.service';
import { SalesPortalService } from './sales-portal.service';
import { SalesTaxRulesService } from './sales-tax-rules.service';
import { SalesPhoneOrdersService } from './sales-phone-orders.service';
import { SalesFxService } from './sales-fx.service';

/**
 * Sales (featureslist §4). Depends on Products, Contacts and Invoicing (module map, rule 30): it
 * prices lines on Products' price lists, sells to Contacts' customers and bills through Invoicing
 * (SalesInvoicingService follows its invoices on the invoice.changed hook). Deliveries come from the
 * Sales-Inventory bridge (modules/sale-stock), which answers the `sale.*` hooks; Sales never
 * imports Inventory. ActivityTimelineService and ModuleHooksService come from global modules.
 */
@Module({
  imports: [DatabaseModule, TypeOrmModule.forFeature([Tenant]), ProductsModule, InvoicingModule, forwardRef(() => NotificationsModule)],
  controllers: [
    SalesOrdersController, SalesSettingsController, SalesReportsController, SalesCommissionsController, SalesTemplatesController,
    SubscriptionsController, SubscriptionPlansController, SalesReturnsController,
    SalesCarriersController, SalesDeliveryCarrierController,
    SalesPortalController, PortalController,
    SalesTaxRulesController,
    SalesPhoneOrdersController,
    SalesFxController,
  ],
  providers: [
    SalesOrdersService, SalesTaxClient, SalesInvoicingService, SalesReportsService, SalesCommissionsService, SalesTemplatesService,
    SubscriptionsService, SubscriptionsScheduler, SalesReturnsService, SalesCarriersService, SalesPortalService, SalesTaxRulesService,
    SalesPhoneOrdersService, SalesFxService,
  ],
  exports: [SalesOrdersService, SalesInvoicingService, SalesReportsService, SalesCommissionsService, SubscriptionsService, SalesReturnsService, SalesCarriersService, SalesPortalService, SalesFxService],
})
export class SalesModule {}
