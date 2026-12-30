import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AccountingController } from './accounting.controller';
import { BankReconciliationController } from './bank-reconciliation.controller';
import { BankReconciliationService } from './bank-reconciliation.service';
import { CashMovesController } from './cash-moves.controller';
import { CashMovesService } from './cash-moves.service';
import { FixedAssetsController } from './fixed-assets.controller';
import { FixedAssetsService } from './fixed-assets.service';
import { TaxDeclarationsController } from './tax-declarations.controller';
import { TaxDeclarationsService } from './tax-declarations.service';
import { ReceivablesController } from './receivables.controller';
import { ReceivablesService } from './receivables.service';
import { AccountingReportsService } from './accounting-reports.service';
import { AccountingService } from './accounting.service';
import { AnalyticController } from './analytic.controller';
import { AnalyticService } from './analytic.service';
import { AccountingReportClient } from './accounting-report.client';
import { IfrsController } from './ifrs.controller';
import { IfrsService } from './ifrs.service';
import { OcrController } from './ocr.controller';
import { OcrService } from './ocr.service';
import { LedgerService } from './ledger.service';

/** Accounting (featureslist §6): chart, journals, entries, settings, reports, bank reconciliation, fixed assets, tax declarations, receivables and payables follow-up, transfers and petty cash, analytic accounting and budgets. Bridges use LedgerService. */
@Module({
  imports: [DatabaseModule, NotificationsModule],
  controllers: [AccountingController, BankReconciliationController, FixedAssetsController, TaxDeclarationsController, ReceivablesController, CashMovesController, AnalyticController, IfrsController, OcrController],
  providers: [AccountingService, AccountingReportsService, AccountingReportClient, LedgerService, BankReconciliationService, FixedAssetsService, TaxDeclarationsService, ReceivablesService, CashMovesService, AnalyticService, IfrsService, OcrService],
  exports: [LedgerService, AccountingService, AnalyticService],
})
export class AccountingModule {}
