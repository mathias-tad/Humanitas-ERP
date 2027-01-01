import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Tenant } from '../auth/entities/tenant.entity';
import { DatabaseModule } from '../database/database.module';
import { AccountingModule } from '../accounting/accounting.module';
import { FleetAccountService } from './fleet-account.service';

/** Fleet <-> Accounting bridge (fleet_account): posts fleet costs, fuel and service logs to the ledger. */
@Module({
  imports: [DatabaseModule, TypeOrmModule.forFeature([Tenant]), AccountingModule],
  providers: [FleetAccountService],
})
export class FleetAccountModule {}
