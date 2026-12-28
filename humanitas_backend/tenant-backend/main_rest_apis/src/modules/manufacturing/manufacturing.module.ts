import { Module, type OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DatabaseModule } from '../database/database.module';
import { InventoryModule } from '../inventory/inventory.module';
import { Tenant } from '../auth/entities/tenant.entity';
import { WorkCentersController } from './work-centers.controller';
import { BomsController } from './boms.controller';
import { OrdersController } from './orders.controller';
import { WorkOrdersController } from './work-orders.controller';
import { QualityController } from './quality.controller';
import { MrpScrapController, MrpUnbuildController } from './scrap.controller';
import { MrpSettingsController } from './settings.controller';
import { MrpReportsController } from './reports.controller';
import { WorkCentersService } from './work-centers.service';
import { BomsService } from './boms.service';
import { OrdersService } from './orders.service';
import { WorkOrdersService } from './work-orders.service';
import { QualityService } from './quality.service';
import { ScrapService } from './scrap.service';
import { MrpSettingsService } from './settings.service';
import { MrpReportsService } from './reports.service';
import { ModuleHooksService } from '../../common/modules/module-hooks.service';
import { registerManufacturingHooks } from './manufacturing.hooks';

/**
 * Manufacturing (MRP) module (featureslist). Depends on Products and Inventory (module map, rule 30):
 * it reads products and plugs into Products' events through ModuleHooksService (a product with
 * active BoMs or manufacturing orders cannot be archived). ActivityTimelineService and
 * ModuleHooksService come from global platform modules.
 */
@Module({
  imports: [DatabaseModule, TypeOrmModule.forFeature([Tenant]), InventoryModule],
  controllers: [
    WorkCentersController, BomsController, OrdersController, WorkOrdersController,
    QualityController, MrpScrapController, MrpUnbuildController,
    MrpSettingsController, MrpReportsController,
  ],
  providers: [
    WorkCentersService, BomsService, OrdersService, WorkOrdersService,
    QualityService, ScrapService, MrpSettingsService, MrpReportsService,
  ],
  exports: [OrdersService, BomsService, WorkCentersService],
})
export class ManufacturingModule implements OnModuleInit {
  constructor(private readonly hooks: ModuleHooksService) {}

  onModuleInit(): void {
    registerManufacturingHooks(this.hooks);
  }
}
