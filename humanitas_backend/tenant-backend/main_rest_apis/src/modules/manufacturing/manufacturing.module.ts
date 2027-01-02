import { Module, type OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DatabaseModule } from '../database/database.module';
import { InventoryModule } from '../inventory/inventory.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { Tenant } from '../auth/entities/tenant.entity';
import { WorkCentersController } from './work-centers.controller';
import { BomsController } from './boms.controller';
import { OrdersController } from './orders.controller';
import { WorkOrdersController } from './work-orders.controller';
import { QualityController } from './quality.controller';
import { MrpScrapController, MrpUnbuildController } from './scrap.controller';
import { MrpSettingsController } from './settings.controller';
import { MrpReportsController } from './reports.controller';
import { PlanningController } from './planning.controller';
import { SchedulingController } from './scheduling.controller';
import { LabourController } from './labour.controller';
import { SubcontractingController } from './subcontracting.controller';
import { QualityAdvancedController } from './quality-advanced.controller';
import { MaintenanceController } from './maintenance.controller';
import { PlmController } from './plm.controller';
import { EthiopiaController } from './ethiopia.controller';
import { LabController } from './lab.controller';
import { IotController } from './iot.controller';
import { EnergyController } from './energy.controller';
import { ComplianceController } from './compliance.controller';
import { StandardsController } from './standards.controller';
import { TradeController } from './trade.controller';
import { ParksController } from './parks.controller';
import { AiManufacturingController } from './ai-manufacturing.controller';
import { ExciseStampsController } from './excise-stamps.controller';
import { SectorTemplatesController } from './sector-templates.controller';
import { WorkCentersService } from './work-centers.service';
import { BomsService } from './boms.service';
import { OrdersService } from './orders.service';
import { WorkOrdersService } from './work-orders.service';
import { QualityService } from './quality.service';
import { ScrapService } from './scrap.service';
import { MrpSettingsService } from './settings.service';
import { MrpReportsService } from './reports.service';
import { PlanningService } from './planning.service';
import { SchedulingService } from './scheduling.service';
import { LabourService } from './labour.service';
import { SubcontractingService } from './subcontracting.service';
import { QualityAdvancedService } from './quality-advanced.service';
import { MaintenanceService } from './maintenance.service';
import { PlmService } from './plm.service';
import { EthiopiaManufacturingService } from './ethiopia.service';
import { ExciseService } from './excise.service';
import { LabService } from './lab.service';
import { IotService } from './iot.service';
import { EnergyService } from './energy.service';
import { ComplianceService } from './compliance.service';
import { StandardsService } from './standards.service';
import { TradeService } from './trade.service';
import { ParksService } from './parks.service';
import { AiManufacturingService } from './ai-manufacturing.service';
import { ExciseStampsService } from './excise-stamps.service';
import { SectorTemplatesService } from './sector-templates.service';
import { ModuleHooksService } from '../../common/modules/module-hooks.service';
import { registerManufacturingHooks } from './manufacturing.hooks';

/**
 * Manufacturing (MRP) module (featureslist). Depends on Products and Inventory (module map, rule 30):
 * it reads products and plugs into Products' events through ModuleHooksService (a product with
 * active BoMs or manufacturing orders cannot be archived). ActivityTimelineService and
 * ModuleHooksService come from global platform modules.
 */
@Module({
  imports: [DatabaseModule, TypeOrmModule.forFeature([Tenant]), InventoryModule, NotificationsModule],
  controllers: [
    WorkCentersController, BomsController, OrdersController, WorkOrdersController,
    QualityController, MrpScrapController, MrpUnbuildController,
    MrpSettingsController, MrpReportsController, PlanningController, SchedulingController, LabourController,
    SubcontractingController, QualityAdvancedController, MaintenanceController, PlmController, EthiopiaController,
    LabController, IotController, EnergyController, ComplianceController, StandardsController, TradeController, ParksController, AiManufacturingController,
    ExciseStampsController, SectorTemplatesController,
  ],
  providers: [
    WorkCentersService, BomsService, OrdersService, WorkOrdersService,
    QualityService, ScrapService, MrpSettingsService, MrpReportsService,
    PlanningService, SchedulingService, LabourService, SubcontractingService, QualityAdvancedService, MaintenanceService, PlmService, EthiopiaManufacturingService, ExciseService,
    LabService, IotService, EnergyService, ComplianceService, StandardsService, TradeService, ParksService, AiManufacturingService,
    ExciseStampsService, SectorTemplatesService,
  ],
  exports: [OrdersService, BomsService, WorkCentersService, PlanningService, SchedulingService, LabourService, SubcontractingService, QualityAdvancedService, MaintenanceService, PlmService, EthiopiaManufacturingService, ExciseService, LabService, IotService, EnergyService, ComplianceService, StandardsService, TradeService, ParksService, AiManufacturingService],
})
export class ManufacturingModule implements OnModuleInit {
  constructor(
    private readonly hooks: ModuleHooksService,
  ) {}

  onModuleInit(): void {
    registerManufacturingHooks(this.hooks);
  }
}
