import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Tenant } from '../auth/entities/tenant.entity';
import { DatabaseModule } from '../database/database.module';
import { AccountingModule } from '../accounting/accounting.module';
import { ValuationClient } from '../inventory/valuation-client';
import { StockAccountController } from './stock-account.controller';
import { StockAccountService } from './stock-account.service';

/** Inventory <-> Accounting bridge (stock_account, featureslist Part B): posts valued stock moves to the ledger. */
@Module({
  imports: [DatabaseModule, TypeOrmModule.forFeature([Tenant]), AccountingModule],
  controllers: [StockAccountController],
  providers: [StockAccountService, ValuationClient],
})
export class StockAccountModule {}
