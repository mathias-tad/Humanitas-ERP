import { Module, type OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DatabaseModule } from '../database/database.module';
import { Tenant } from '../auth/entities/tenant.entity';
import { InvoicingModule } from '../invoicing/invoicing.module';
import { ModuleHooksService } from '../../common/modules/module-hooks.service';
import { FleetInvoicingBridgeService } from './fleet-invoicing.service';
import { registerFleetInvoicingHooks } from './fleet-invoicing.hooks';

/**
 * Fleet <-> Invoicing bridge (featureslist §28). When Invoicing is subscribed, rental charges
 * become proper invoices. It listens for `invoice.changed` to follow payments. Neither Fleet
 * nor Invoicing imports the other (rule 30); this bridge, built on both, connects them.
 */
@Module({
  imports: [DatabaseModule, TypeOrmModule.forFeature([Tenant]), InvoicingModule],
  providers: [FleetInvoicingBridgeService],
  exports: [FleetInvoicingBridgeService],
})
export class FleetInvoicingModule implements OnModuleInit {
  constructor(
    private readonly hooks: ModuleHooksService,
    private readonly bridge: FleetInvoicingBridgeService,
  ) {}

  onModuleInit(): void {
    registerFleetInvoicingHooks(this.hooks, this.bridge);
  }
}
