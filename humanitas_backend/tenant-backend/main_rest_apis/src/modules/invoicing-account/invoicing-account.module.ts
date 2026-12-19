import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Tenant } from '../auth/entities/tenant.entity';
import { DatabaseModule } from '../database/database.module';
import { AccountingModule } from '../accounting/accounting.module';
import { InvoicingAccountController } from './invoicing-account.controller';
import { InvoicingAccountService } from './invoicing-account.service';

/** Invoicing <-> Accounting bridge (featureslist Part B): posts invoices, bills and payments to the ledger. */
@Module({
  imports: [DatabaseModule, TypeOrmModule.forFeature([Tenant]), AccountingModule],
  controllers: [InvoicingAccountController],
  providers: [InvoicingAccountService],
})
export class InvoicingAccountModule {}
