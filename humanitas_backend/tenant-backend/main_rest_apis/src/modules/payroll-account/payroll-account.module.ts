import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Tenant } from '../auth/entities/tenant.entity';
import { DatabaseModule } from '../database/database.module';
import { AccountingModule } from '../accounting/accounting.module';
import { PayrollAccountService } from './payroll-account.service';

/** Payroll <-> Accounting bridge (payroll_account, featureslist §6): posts completed payroll runs to the ledger. */
@Module({
  imports: [DatabaseModule, TypeOrmModule.forFeature([Tenant]), AccountingModule],
  providers: [PayrollAccountService],
})
export class PayrollAccountModule {}
