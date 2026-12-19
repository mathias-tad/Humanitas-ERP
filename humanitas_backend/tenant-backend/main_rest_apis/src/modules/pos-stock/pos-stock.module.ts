import { Module, type OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DatabaseModule } from '../database/database.module';
import { Tenant } from '../auth/entities/tenant.entity';
import { InventoryModule } from '../inventory/inventory.module';
import { ModuleHooksService } from '../../common/modules/module-hooks.service';
import { PosStockBridgeService } from './pos-stock.service';
import { registerPosStockHooks } from './pos-stock.hooks';

/**
 * POS <-> Inventory bridge (featureslist §28). When a POS order is paid it creates a delivery
 * from the terminal's warehouse and validates it immediately. On refund it returns the goods.
 * Neither POS nor Inventory imports the other (rule 30); this bridge connects them through hooks.
 */
@Module({
  imports: [DatabaseModule, TypeOrmModule.forFeature([Tenant]), InventoryModule],
  providers: [PosStockBridgeService],
  exports: [PosStockBridgeService],
})
export class PosStockModule implements OnModuleInit {
  constructor(
    private readonly hooks: ModuleHooksService,
    private readonly bridge: PosStockBridgeService,
  ) {}

  onModuleInit(): void {
    registerPosStockHooks(this.hooks, this.bridge);
  }
}
