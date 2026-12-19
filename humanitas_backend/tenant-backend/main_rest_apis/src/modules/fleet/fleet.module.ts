import { FleetHistoryController } from './fleet-history.controller';
import { FleetHistoryService } from './fleet-history.service';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DatabaseModule } from '../database/database.module';
import { Tenant } from '../auth/entities/tenant.entity';
import { FleetController, FleetRentalController, FleetSettingsController } from './fleet.controller';
import { FleetService } from './fleet.service';
import { FleetVehiclesService } from './fleet-vehicles.service';
import { FleetDriversService } from './fleet-drivers.service';
import { FleetMaintenanceService } from './fleet-maintenance.service';
import { FleetRentalService } from './fleet-rental.service';
import { FleetAlertsService } from './fleet-alerts.service';
import { FleetDashboardService } from './fleet-dashboard.service';
import { FleetRentalReportsService } from './fleet-rental-reports.service';
import { FleetTelematicsModule } from './telematics/fleet-telematics.module';

/**
 * Fleet Management (featureslist; Odoo Fleet + rental extensions): vehicles, drivers, GPS/telematics,
 * fuel logs, EV charging, maintenance plans, service logs, costs, geofences, trips, rental bookings,
 * contracts, inspections and timesheets. Builds on Contacts (module map, rule 30).
 */
@Module({
  imports: [DatabaseModule, TypeOrmModule.forFeature([Tenant]), FleetTelematicsModule],
  controllers: [FleetController, FleetRentalController, FleetSettingsController, FleetHistoryController],
  providers: [
    FleetService,
    FleetVehiclesService,
    FleetDriversService,
    FleetMaintenanceService,
    FleetRentalService,
    FleetAlertsService,
    FleetDashboardService,
    FleetRentalReportsService,
    FleetHistoryService,
  ],
  exports: [FleetService, FleetVehiclesService, FleetTelematicsModule],
})
export class FleetModule {}
