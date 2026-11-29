import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DatabaseModule } from '../database/database.module';
import { Tenant } from '../auth/entities/tenant.entity';
import { InvoicePaymentsController, InvoicesController, InvoicingSettingsController } from './invoicing.controller';
import { InvoicesService } from './invoices.service';
import { TaxClient } from './tax.client';

/**
 * Invoicing (featureslist §4 and §39; Odoo Invoicing). Depends on Products and Contacts (module
 * map, rule 30). Sales, POS and the online store build on it: they make drafts with
 * InvoicesService.createFromSource and follow them on the `invoice.changed` hook. The tax client is
 * exported so those modules price their documents with the same calculator. ActivityTimelineService
 * and ModuleHooksService come from global modules.
 */
@Module({
  imports: [DatabaseModule, TypeOrmModule.forFeature([Tenant])],
  controllers: [InvoicesController, InvoicePaymentsController, InvoicingSettingsController],
  providers: [InvoicesService, TaxClient],
  exports: [InvoicesService, TaxClient],
})
export class InvoicingModule {}
