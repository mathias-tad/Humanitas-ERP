import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AccountingController } from './accounting.controller';
import { AccountingReportsService } from './accounting-reports.service';
import { AccountingService } from './accounting.service';
import { LedgerService } from './ledger.service';

/** Accounting (featureslist §6): chart, journals, entries, settings, reports. Bridges use LedgerService. */
@Module({
  imports: [DatabaseModule],
  controllers: [AccountingController],
  providers: [AccountingService, AccountingReportsService, LedgerService],
  exports: [LedgerService, AccountingService],
})
export class AccountingModule {}
