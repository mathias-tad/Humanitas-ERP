import { Module, type OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DatabaseModule } from '../database/database.module';
import { Tenant } from '../auth/entities/tenant.entity';
import { ModuleHooksService } from '../../common/modules/module-hooks.service';
import { MrpPurchaseBridgeService } from './mrp-purchase.service';
import { registerMrpPurchaseHooks } from './mrp-purchase.hooks';

/**
 * Manufacturing <-> Purchasing bridge (featureslist §28). When a manufacturing order is confirmed,
 * the bridge checks material availability and records purchase suggestions for any shortages.
 * Neither Manufacturing nor Purchasing imports the other (rule 30); this bridge connects them
 * through hooks.
 */
@Module({
  imports: [DatabaseModule, TypeOrmModule.forFeature([Tenant])],
  providers: [MrpPurchaseBridgeService],
  exports: [MrpPurchaseBridgeService],
})
export class MrpPurchaseModule implements OnModuleInit {
  constructor(
    private readonly hooks: ModuleHooksService,
    private readonly bridge: MrpPurchaseBridgeService,
  ) {}

  onModuleInit(): void {
    registerMrpPurchaseHooks(this.hooks, this.bridge);
  }
}
