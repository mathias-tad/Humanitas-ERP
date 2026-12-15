import { Module, type OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DatabaseModule } from '../database/database.module';
import { Tenant } from '../auth/entities/tenant.entity';
import { ModuleHooksService } from '../../common/modules/module-hooks.service';
import { InvoicingModule } from '../invoicing/invoicing.module';
import { PurchasingModule } from '../purchasing/purchasing.module';
import { BillPurchaseMatchController, PurchaseOrderBillsController } from './purchase-invoicing.controller';
import { PurchaseInvoicingService } from './purchase-invoicing.service';
import { registerPurchaseInvoicingHooks } from './purchase-invoicing.hooks';

/**
 * Purchasing <-> Invoicing bridge (featureslist §3; Odoo's purchase bills and 3-way match). Built on
 * both modules, so neither imports the other (rule 30). It plugs into their hooks when the app starts.
 */
@Module({
  imports: [DatabaseModule, TypeOrmModule.forFeature([Tenant]), InvoicingModule, PurchasingModule],
  controllers: [PurchaseOrderBillsController, BillPurchaseMatchController],
  providers: [PurchaseInvoicingService],
})
export class PurchaseInvoicingModule implements OnModuleInit {
  constructor(private readonly hooks: ModuleHooksService, private readonly bridge: PurchaseInvoicingService) {}

  onModuleInit(): void {
    registerPurchaseInvoicingHooks(this.hooks, this.bridge);
  }
}
