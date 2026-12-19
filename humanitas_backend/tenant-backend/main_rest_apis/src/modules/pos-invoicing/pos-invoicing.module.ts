import { Module, type OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DatabaseModule } from '../database/database.module';
import { Tenant } from '../auth/entities/tenant.entity';
import { InvoicingModule } from '../invoicing/invoicing.module';
import { ModuleHooksService } from '../../common/modules/module-hooks.service';
import { PosInvoicingBridgeService } from './pos-invoicing.service';
import { registerPosInvoicingHooks } from './pos-invoicing.hooks';

/**
 * POS <-> Invoicing bridge (featureslist §28). When a POS order is paid it becomes a real invoice
 * with real payments and MoR receipts. Neither POS nor Invoicing imports the other (rule 30);
 * this bridge, built on both, connects them through hooks.
 */
@Module({
  imports: [DatabaseModule, TypeOrmModule.forFeature([Tenant]), InvoicingModule],
  providers: [PosInvoicingBridgeService],
  exports: [PosInvoicingBridgeService],
})
export class PosInvoicingModule implements OnModuleInit {
  constructor(
    private readonly hooks: ModuleHooksService,
    private readonly bridge: PosInvoicingBridgeService,
  ) {}

  onModuleInit(): void {
    registerPosInvoicingHooks(this.hooks, this.bridge);
  }
}
