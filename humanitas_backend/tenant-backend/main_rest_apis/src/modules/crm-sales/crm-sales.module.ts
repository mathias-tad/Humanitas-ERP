import { Module, type OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DatabaseModule } from '../database/database.module';
import { Tenant } from '../auth/entities/tenant.entity';
import { ModuleHooksService } from '../../common/modules/module-hooks.service';
import { CrmModule } from '../crm/crm.module';
import { SalesModule } from '../sales/sales.module';
import { CrmSalesController } from './crm-sales.controller';
import { CrmSalesService } from './crm-sales.service';

/**
 * CRM <-> Sales bridge (featureslist §28; like sale_stock for Sales <-> Inventory). Built on both
 * modules so neither imports the other. Quotations are made through Sales; the deal follows its
 * quotation through the Sales hooks.
 */
@Module({
  imports: [DatabaseModule, TypeOrmModule.forFeature([Tenant]), CrmModule, SalesModule],
  controllers: [CrmSalesController],
  providers: [CrmSalesService],
  exports: [CrmSalesService],
})
export class CrmSalesModule implements OnModuleInit {
  constructor(private readonly hooks: ModuleHooksService, private readonly bridge: CrmSalesService) {}

  onModuleInit(): void {
    this.hooks.on('sale.confirmed', 'crm_sales', ({ ctx, conn, order }) => this.bridge.onSaleConfirmed(ctx, conn, order.id));
    this.hooks.on('sale.cancelled', 'crm_sales', ({ ctx, conn, orderId }) => this.bridge.onSaleCancelled(ctx, conn, orderId));
  }
}
