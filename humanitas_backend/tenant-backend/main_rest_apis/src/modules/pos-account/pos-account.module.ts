import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Tenant } from '../auth/entities/tenant.entity';
import { DatabaseModule } from '../database/database.module';
import { AccountingModule } from '../accounting/accounting.module';
import { PosAccountService } from './pos-account.service';

/** POS <-> Accounting bridge (pos_account, featureslist §6): posts POS orders not handled by invoicing. */
@Module({
  imports: [DatabaseModule, TypeOrmModule.forFeature([Tenant]), AccountingModule],
  providers: [PosAccountService],
})
export class PosAccountModule {}
