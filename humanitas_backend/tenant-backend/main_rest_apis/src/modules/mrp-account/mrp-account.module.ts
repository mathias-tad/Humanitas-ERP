import { Module, type OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DatabaseModule } from '../database/database.module';
import { Tenant } from '../auth/entities/tenant.entity';
import { AccountingModule } from '../accounting/accounting.module';
import { ModuleHooksService } from '../../common/modules/module-hooks.service';
import { MrpAccountBridgeService } from './mrp-account.service';
import { registerMrpAccountHooks } from './mrp-account.hooks';

/**
 * Manufacturing <-> Accounting bridge (featureslist §28). When a manufacturing order is completed,
 * the bridge posts journal entries for finished goods and WIP clearing. Neither Manufacturing nor
 * Accounting imports the other (rule 30); this bridge, built on both, connects them through hooks.
 */
@Module({
  imports: [DatabaseModule, TypeOrmModule.forFeature([Tenant]), AccountingModule],
  providers: [MrpAccountBridgeService],
  exports: [MrpAccountBridgeService],
})
export class MrpAccountModule implements OnModuleInit {
  constructor(
    private readonly hooks: ModuleHooksService,
    private readonly bridge: MrpAccountBridgeService,
  ) {}

  onModuleInit(): void {
    registerMrpAccountHooks(this.hooks, this.bridge);
  }
}
