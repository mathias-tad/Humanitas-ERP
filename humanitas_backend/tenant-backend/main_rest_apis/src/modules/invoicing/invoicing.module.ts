import { CustomerMessagesController } from './customer-messages/customer-messages.controller';
import { CustomerMessagesService } from './customer-messages/customer-messages.service';
import { PublicDocumentsController } from './customer-messages/public-documents.controller';
import { NotificationsModule } from '../notifications/notifications.module';
import { EimsCertificatesController } from './eims/eims-certificates.controller';
import { EimsCertificatesService } from './eims/eims-certificates.service';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DatabaseModule } from '../database/database.module';
import { Tenant } from '../auth/entities/tenant.entity';
import { CustomerStoreCreditController, EimsController, InvoicePaymentsController, InvoicesController, InvoicingSettingsController } from './invoicing.controller';
import { InvoicesService } from './invoices.service';
import { BillPaymentsController, VendorBillsController } from './vendor-bills.controller';
import { VendorBillsService } from './vendor-bills.service';
import { VendorPaymentsController } from './vendor-payments.controller';
import { VendorPaymentsService } from './vendor-payments.service';
import { WithholdingCertificatesController } from './withholding-certificates.controller';
import { WithholdingCertificatesService } from './withholding-certificates.service';
import { TaxClient } from './tax.client';
import { EimsService } from './eims/eims.service';
import { EimsReportsService } from './eims/eims-reports.service';
import { EimsReportsController } from './eims/eims-reports.controller';
import { EimsExportsService } from './eims/eims-exports.service';
import { EimsExportsController } from './eims/eims-exports.controller';
import { EimsCodesService } from './eims/eims-codes.service';
import { EimsCodesController } from './eims/eims-codes.controller';
import { EimsSystemsController } from './eims/eims-systems.controller';
import { EimsSystemsService } from './eims/eims-systems.service';
import { EimsBranchesController } from './eims/eims-branches.controller';
import { EimsBranchesService } from './eims/eims-branches.service';
import { EimsSecrets } from './eims/eims.secrets';
import { MorClient } from './eims/mor.client';
import { EimsCron } from './eims/eims.cron';

/**
 * Invoicing (featureslist §4 and §39; Odoo Invoicing) with Ethiopian MoR e-invoicing built in.
 * Depends on Products and Contacts (module map, rule 30). Sales and (later) POS and the online store
 * build on it: they make drafts with InvoicesService.createFromSource and follow them on the
 * `invoice.changed` hook. The tax client is exported so they price with the same calculator.
 * ActivityTimelineService and ModuleHooksService come from global modules.
 */
@Module({
  imports: [DatabaseModule, NotificationsModule, TypeOrmModule.forFeature([Tenant])],
  controllers: [InvoicesController, InvoicePaymentsController, InvoicingSettingsController, CustomerStoreCreditController, EimsController, EimsCertificatesController, EimsReportsController, EimsExportsController, EimsCodesController, EimsSystemsController, EimsBranchesController, CustomerMessagesController, PublicDocumentsController, VendorBillsController, BillPaymentsController, VendorPaymentsController, WithholdingCertificatesController],
  providers: [
    InvoicesService, VendorBillsService, VendorPaymentsService, WithholdingCertificatesService, TaxClient, EimsService, EimsCertificatesService, EimsReportsService, EimsExportsService, EimsCodesService, EimsSystemsService, EimsBranchesService, CustomerMessagesService, EimsCron,
    { provide: EimsSecrets, useFactory: () => new EimsSecrets(process.env) },
    { provide: MorClient, useFactory: () => new MorClient() },
  ],
  exports: [InvoicesService, VendorBillsService, WithholdingCertificatesService, TaxClient, EimsService, CustomerMessagesService],
})
export class InvoicingModule {}
