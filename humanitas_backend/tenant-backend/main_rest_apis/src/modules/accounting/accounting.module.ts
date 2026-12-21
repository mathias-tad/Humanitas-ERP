import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AccountingController } from './accounting.controller';
import { BankReconciliationController } from './bank-reconciliation.controller';
import { BankReconciliationService } from './bank-reconciliation.service';
import { FixedAssetsController } from './fixed-assets.controller';
import { FixedAssetsService } from './fixed-assets.service';
import { TaxDeclarationsController } from './tax-declarations.controller';
import { TaxDeclarationsService } from './tax-declarations.service';
import { AccountingReportsService } from './accounting-reports.service';
import { AccountingService } from './accounting.service';
import { LedgerService } from './ledger.service';

/** Accounting (featureslist §6): chart, journals, entries, settings, reports, bank reconciliation, fixed assets, tax declarations. Bridges use LedgerService. */
@Module({
  imports: [DatabaseModule],
  controllers: [AccountingController, BankReconciliationController, FixedAssetsController, TaxDeclarationsController],
  providers: [AccountingService, AccountingReportsService, LedgerService, BankReconciliationService, FixedAssetsService, TaxDeclarationsService],
  exports: [LedgerService, AccountingService],
})
export class AccountingModule {}
