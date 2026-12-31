import { Module, type OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DatabaseModule } from '../database/database.module';
import { Tenant } from '../auth/entities/tenant.entity';
import {
  InventoryLocationsController,
  InventoryStockController,
  InventoryTransfersController,
  InventoryTransitController,
  InventoryWarehousesController,
} from './inventory.controllers';
import { TransitService } from './transit.service';
import { ForecastService } from './forecast.service';
import { BatchesService } from './batches.service';
import { InventoryBatchesController } from './batches.controller';
import { StockRequestsService } from './requests.service';
import { InventoryStockRequestsController } from './requests.controller';
import { InventoryForecastController } from './forecast.controller';
import { WarehousesService } from './warehouses.service';
import { StockService } from './stock.service';
import { TransfersService } from './transfers.service';
import { ValuationClient } from './valuation-client';
import { StocktakesService } from './stocktakes.service';
import { InventoryStocktakesController } from './stocktakes.controller';
import { LotsService } from './lots.service';
import { ReplenishmentService } from './replenishment.service';
import { InventoryReplenishmentController } from './replenishment.controller';
import { ScrapService } from './scrap.service';
import { InventoryScrapController } from './scrap.controller';
import { InventorySettingsService } from './settings.service';
import { InventoryOverviewService } from './overview.service';
import { InventoryOverviewController, InventorySettingsController } from './settings.controller';
import { InventoryReportsService } from './reports.service';
import { InventoryReportsController } from './reports.controller';
import { InventoryRoutesService } from './routes.service';
import { InventoryPackagesService } from './packages.service';
import { InventoryPackagesController, InventoryTransferPackagesController } from './packages.controller';
import { InventoryOperationsController, InventoryPutawayController, InventoryRoutesController } from './routes.controller';
import { StockRoutesService } from './stock-routes.service';
import { InventoryStockRoutesController, InventoryConsignmentController } from './stock-routes.controller';
import { InventoryLotsController, InventoryTrackingController, InventoryTransferLotsController } from './lots.controller';
import { ModuleHooksService } from '../../common/modules/module-hooks.service';
import { registerInventoryHooks } from './inventory.hooks';
import { DeliveryProofsService } from './proofs.service';
import { InventoryDeliveryProofsController } from './proofs.controller';

/**
 * Inventory & Warehouse Management (featureslist §2). Depends on Products (module map, rule 30):
 * it reads products and plugs into Products' events through ModuleHooksService (a product with
 * stock cannot be archived); Products never imports it. ActivityTimelineService and
 * ModuleHooksService come from global platform modules.
 */
@Module({
  imports: [DatabaseModule, TypeOrmModule.forFeature([Tenant])],
  controllers: [
    InventoryWarehousesController, InventoryLocationsController, InventoryStockController, InventoryTransfersController,
    InventoryStocktakesController, InventoryLotsController, InventoryTrackingController, InventoryTransferLotsController,
    InventoryReplenishmentController, InventoryScrapController, InventorySettingsController, InventoryOverviewController,
    InventoryReportsController, InventoryRoutesController, InventoryPutawayController, InventoryOperationsController,
    InventoryPackagesController, InventoryTransferPackagesController, InventoryTransitController, InventoryForecastController, InventoryBatchesController, InventoryStockRequestsController,
    InventoryDeliveryProofsController,
    InventoryStockRoutesController, InventoryConsignmentController,
  ],
  providers: [WarehousesService, StockService, TransfersService, StocktakesService, LotsService, ReplenishmentService, ScrapService, InventorySettingsService,
    InventoryOverviewService, InventoryReportsService, InventoryRoutesService, InventoryPackagesService, TransitService, ForecastService, BatchesService, StockRequestsService, DeliveryProofsService, ValuationClient, StockRoutesService],
  exports: [WarehousesService, StockService, TransfersService, StocktakesService, LotsService, ReplenishmentService, ScrapService],
})
export class InventoryModule implements OnModuleInit {
  constructor(private readonly hooks: ModuleHooksService) {}

  onModuleInit(): void {
    registerInventoryHooks(this.hooks);
  }
}
