import { BadRequestException, Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import {
  VEHICLE_PERMISSIONS, DRIVER_PERMISSIONS, FLEET_DOCUMENT_PERMISSIONS, GPS_DEVICE_PERMISSIONS,
  FUEL_LOG_PERMISSIONS, EV_CHARGING_PERMISSIONS, MAINTENANCE_PERMISSIONS, FLEET_COST_PERMISSIONS,
  FLEET_ALERT_PERMISSIONS, GEOFENCE_PERMISSIONS, TRIP_PERMISSIONS, FLEET_SETTINGS_PERMISSIONS,
  RENTAL_PERMISSIONS, RENTAL_CONTRACT_PERMISSIONS, RENTAL_INSPECTION_PERMISSIONS,
  RENTAL_TIMESHEET_PERMISSIONS, FLEET_DASHBOARD_PERMISSIONS, LIVE_MAP_PERMISSIONS, FLEET_REPORT_PERMISSIONS,
} from './fleet.permissions';
import { FleetService } from './fleet.service';
import { FleetVehiclesService } from './fleet-vehicles.service';
import { FleetMaintenanceService } from './fleet-maintenance.service';
import { FleetRentalService } from './fleet-rental.service';
import { FleetAlertsService } from './fleet-alerts.service';
import { FleetDashboardService } from './fleet-dashboard.service';
import { FleetRentalReportsService } from './fleet-rental-reports.service';
import { FleetRegistryService } from './telematics/fleet-registry.service';
import { validateDeviceId } from './telematics/fleet-devices.service';
import {
  ArchiveVehicleDto, CreateVehicleDto, UpdateVehicleDto, ListVehiclesQueryDto,
  CreateDriverDto, UpdateDriverDto, ListDriversQueryDto,
  CreateDocumentDto, UpdateDocumentDto, ListDocumentsQueryDto,
  CreateFuelLogDto, UpdateFuelLogDto, ListFuelLogsQueryDto,
  CreateEvChargingDto, UpdateEvChargingDto, ListEvChargingQueryDto,
  CreateMaintenancePlanDto, UpdateMaintenancePlanDto, ListMaintenanceQueryDto,
  CreateServiceLogDto, ListServiceLogsQueryDto,
  CreateCostDto, UpdateCostDto, ListCostsQueryDto,
  ListAlertsQueryDto,
  CreateMeterReadingDto, ListMeterReadingsQueryDto,
  CreateGeofenceDto, UpdateGeofenceDto, ListGeofencesQueryDto,
  ListTripsQueryDto,
  CreateIncidentDto, UpdateIncidentDto, ListIncidentsQueryDto,
  CreateGpsDeviceDto, ListGpsDevicesQueryDto,
  CreateRentalBookingDto, UpdateRentalBookingDto, ListRentalBookingsQueryDto,
  CreateRentalContractDto, CreateRentalInspectionDto, CreateRentalChargeDto,
  CreateRentalTimesheetDto, ListRentalTimesheetsQueryDto,
  UpdateFleetSettingsDto, CreateRentalClassDto, UpdateRentalClassDto, CreateRentalPriceListDto, UpdateRentalPriceListDto,
} from './fleet.dto';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const r = (o: object) => o as any;

/** Fleet vehicles, drivers, documents, fuel, maintenance, costs, alerts, GPS, geofences, trips, incidents (rule 27: one permission per action). */
@Controller('fleet')
@RequireModule('fleet')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class FleetController {
  constructor(
    private readonly service: FleetService,
    private readonly vehicles: FleetVehiclesService,
    private readonly maintenance: FleetMaintenanceService,
    private readonly alerts: FleetAlertsService,
    private readonly dashboard: FleetDashboardService,
    private readonly registry: FleetRegistryService,
  ) {}

  // ── Dashboard ───────────────────────────────────────────────────────────────

  @Get('dashboard')
  @RequirePermissions(FLEET_DASHBOARD_PERMISSIONS.view)
  getDashboard(@Request() req: AuthenticatedRequest) {
    const ctx = catalogContext(req);
    return this.dashboard.getStats(ctx);
  }

  // ── Vehicles ────────────────────────────────────────────────────────────────

  @Get('vehicles')
  @RequirePermissions(VEHICLE_PERMISSIONS.view)
  listVehicles(@Request() req: AuthenticatedRequest, @Query() q: ListVehiclesQueryDto) {
    const ctx = catalogContext(req);
    return this.vehicles.list(ctx, q);
  }

  @Get('vehicles/:id')
  @RequirePermissions(VEHICLE_PERMISSIONS.view)
  getVehicle(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    const ctx = catalogContext(req);
    return this.vehicles.get(ctx, id);
  }

  @Post('vehicles')
  @RequirePermissions(VEHICLE_PERMISSIONS.create)
  createVehicle(@Request() req: AuthenticatedRequest, @Body() dto: CreateVehicleDto) {
    const ctx = catalogContext(req);
    return this.vehicles.create(ctx, r(dto));
  }

  @Patch('vehicles/:id')
  @RequirePermissions(VEHICLE_PERMISSIONS.edit)
  updateVehicle(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateVehicleDto) {
    const ctx = catalogContext(req);
    return this.vehicles.update(ctx, id, r(dto));
  }

  @Post('vehicles/:id/archive')
  @RequirePermissions(VEHICLE_PERMISSIONS.archive)
  archiveVehicle(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ArchiveVehicleDto) {
    const ctx = catalogContext(req);
    return this.vehicles.archive(ctx, id, r(dto));
  }

  @Post('vehicles/:id/restore')
  @RequirePermissions(VEHICLE_PERMISSIONS.edit)
  restoreVehicle(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    const ctx = catalogContext(req);
    return this.vehicles.restore(ctx, id);
  }

  @Delete('vehicles/:id')
  @RequirePermissions(VEHICLE_PERMISSIONS.delete)
  removeVehicle(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    const ctx = catalogContext(req);
    return this.vehicles.remove(ctx, id);
  }

  // ── Drivers ─────────────────────────────────────────────────────────────────

  @Get('drivers')
  @RequirePermissions(DRIVER_PERMISSIONS.view)
  listDrivers(@Request() req: AuthenticatedRequest, @Query() q: ListDriversQueryDto) {
    const ctx = catalogContext(req);
    return this.service.listDrivers(ctx, q);
  }

  @Get('drivers/:id')
  @RequirePermissions(DRIVER_PERMISSIONS.view)
  getDriver(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    const ctx = catalogContext(req);
    return this.service.getDriver(ctx, id);
  }

  @Post('drivers')
  @RequirePermissions(DRIVER_PERMISSIONS.create)
  createDriver(@Request() req: AuthenticatedRequest, @Body() dto: CreateDriverDto) {
    const ctx = catalogContext(req);
    return this.service.createDriver(ctx, r(dto));
  }

  @Patch('drivers/:id')
  @RequirePermissions(DRIVER_PERMISSIONS.edit)
  updateDriver(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateDriverDto) {
    const ctx = catalogContext(req);
    return this.service.updateDriver(ctx, id, r(dto));
  }

  @Delete('drivers/:id')
  @RequirePermissions(DRIVER_PERMISSIONS.delete)
  removeDriver(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    const ctx = catalogContext(req);
    return this.service.removeDriver(ctx, id);
  }

  // ── Documents ───────────────────────────────────────────────────────────────

  @Get('documents')
  @RequirePermissions(FLEET_DOCUMENT_PERMISSIONS.view)
  listDocuments(@Request() req: AuthenticatedRequest, @Query() q: ListDocumentsQueryDto) {
    const ctx = catalogContext(req);
    return this.service.listDocuments(ctx, q);
  }

  @Post('documents')
  @RequirePermissions(FLEET_DOCUMENT_PERMISSIONS.create)
  createDocument(@Request() req: AuthenticatedRequest, @Body() dto: CreateDocumentDto) {
    const ctx = catalogContext(req);
    return this.service.createDocument(ctx, r(dto));
  }

  @Patch('documents/:id')
  @RequirePermissions(FLEET_DOCUMENT_PERMISSIONS.edit)
  updateDocument(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateDocumentDto) {
    const ctx = catalogContext(req);
    return this.service.updateDocument(ctx, id, r(dto));
  }

  @Delete('documents/:id')
  @RequirePermissions(FLEET_DOCUMENT_PERMISSIONS.delete)
  removeDocument(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    const ctx = catalogContext(req);
    return this.service.deleteDocument(ctx, id);
  }

  // ── Fuel Logs ───────────────────────────────────────────────────────────────

  @Get('fuel-logs')
  @RequirePermissions(FUEL_LOG_PERMISSIONS.view)
  listFuelLogs(@Request() req: AuthenticatedRequest, @Query() q: ListFuelLogsQueryDto) {
    const ctx = catalogContext(req);
    return this.service.listFuelLogs(ctx, q);
  }

  @Post('fuel-logs')
  @RequirePermissions(FUEL_LOG_PERMISSIONS.create)
  createFuelLog(@Request() req: AuthenticatedRequest, @Body() dto: CreateFuelLogDto) {
    const ctx = catalogContext(req);
    return this.service.createFuelLog(ctx, r(dto));
  }

  @Patch('fuel-logs/:id')
  @RequirePermissions(FUEL_LOG_PERMISSIONS.edit)
  updateFuelLog(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateFuelLogDto) {
    const ctx = catalogContext(req);
    return this.service.updateFuelLog(ctx, id, r(dto));
  }

  @Delete('fuel-logs/:id')
  @RequirePermissions(FUEL_LOG_PERMISSIONS.delete)
  removeFuelLog(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    const ctx = catalogContext(req);
    return this.service.deleteFuelLog(ctx, id);
  }

  // ── EV Charging ─────────────────────────────────────────────────────────────

  @Get('ev-charging')
  @RequirePermissions(EV_CHARGING_PERMISSIONS.view)
  listEvCharging(@Request() req: AuthenticatedRequest, @Query() q: ListEvChargingQueryDto) {
    const ctx = catalogContext(req);
    return this.service.listEvCharging(ctx, q);
  }

  @Post('ev-charging')
  @RequirePermissions(EV_CHARGING_PERMISSIONS.create)
  createEvCharging(@Request() req: AuthenticatedRequest, @Body() dto: CreateEvChargingDto) {
    const ctx = catalogContext(req);
    return this.service.createEvCharging(ctx, r(dto));
  }

  @Patch('ev-charging/:id')
  @RequirePermissions(EV_CHARGING_PERMISSIONS.edit)
  updateEvCharging(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateEvChargingDto) {
    const ctx = catalogContext(req);
    return this.service.updateEvCharging(ctx, id, r(dto));
  }

  // ── Maintenance Plans ───────────────────────────────────────────────────────

  @Get('maintenance')
  @RequirePermissions(MAINTENANCE_PERMISSIONS.view)
  listMaintenancePlans(@Request() req: AuthenticatedRequest, @Query() q: ListMaintenanceQueryDto) {
    const ctx = catalogContext(req);
    return this.maintenance.listPlans(ctx, q);
  }

  @Post('maintenance')
  @RequirePermissions(MAINTENANCE_PERMISSIONS.create)
  createMaintenancePlan(@Request() req: AuthenticatedRequest, @Body() dto: CreateMaintenancePlanDto) {
    const ctx = catalogContext(req);
    return this.maintenance.createPlan(ctx, r(dto));
  }

  @Patch('maintenance/:id')
  @RequirePermissions(MAINTENANCE_PERMISSIONS.edit)
  updateMaintenancePlan(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateMaintenancePlanDto) {
    const ctx = catalogContext(req);
    return this.maintenance.updatePlan(ctx, id, r(dto));
  }

  // ── Service Logs ────────────────────────────────────────────────────────────

  @Get('service-logs')
  @RequirePermissions(MAINTENANCE_PERMISSIONS.view)
  listServiceLogs(@Request() req: AuthenticatedRequest, @Query() q: ListServiceLogsQueryDto) {
    const ctx = catalogContext(req);
    return this.maintenance.listServiceLogs(ctx, q);
  }

  @Post('service-logs')
  @RequirePermissions(MAINTENANCE_PERMISSIONS.create)
  createServiceLog(@Request() req: AuthenticatedRequest, @Body() dto: CreateServiceLogDto) {
    const ctx = catalogContext(req);
    return this.maintenance.createServiceLog(ctx, r(dto));
  }

  // ── Costs ───────────────────────────────────────────────────────────────────

  @Get('costs')
  @RequirePermissions(FLEET_COST_PERMISSIONS.view)
  listCosts(@Request() req: AuthenticatedRequest, @Query() q: ListCostsQueryDto) {
    const ctx = catalogContext(req);
    return this.service.listCosts(ctx, q);
  }

  @Post('costs')
  @RequirePermissions(FLEET_COST_PERMISSIONS.create)
  createCost(@Request() req: AuthenticatedRequest, @Body() dto: CreateCostDto) {
    const ctx = catalogContext(req);
    return this.service.createCost(ctx, r(dto));
  }

  @Patch('costs/:id')
  @RequirePermissions(FLEET_COST_PERMISSIONS.edit)
  updateCost(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCostDto) {
    const ctx = catalogContext(req);
    return this.service.updateCost(ctx, id, r(dto));
  }

  @Delete('costs/:id')
  @RequirePermissions(FLEET_COST_PERMISSIONS.delete)
  removeCost(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    const ctx = catalogContext(req);
    return this.service.removeCost(ctx, id);
  }

  // ── Alerts ──────────────────────────────────────────────────────────────────

  @Get('alerts')
  @RequirePermissions(FLEET_ALERT_PERMISSIONS.view)
  listAlerts(@Request() req: AuthenticatedRequest, @Query() q: ListAlertsQueryDto) {
    const ctx = catalogContext(req);
    return this.alerts.list(ctx, q);
  }

  @Post('alerts/:id/acknowledge')
  @RequirePermissions(FLEET_ALERT_PERMISSIONS.acknowledge)
  acknowledgeAlert(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    const ctx = catalogContext(req);
    return this.alerts.acknowledge(ctx, id);
  }

  @Post('alerts/:id/resolve')
  @RequirePermissions(FLEET_ALERT_PERMISSIONS.resolve)
  resolveAlert(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    const ctx = catalogContext(req);
    return this.alerts.resolve(ctx, id);
  }

  // ── Meter Readings ──────────────────────────────────────────────────────────

  @Get('meter-readings')
  @RequirePermissions(VEHICLE_PERMISSIONS.view)
  listMeterReadings(@Request() req: AuthenticatedRequest, @Query() q: ListMeterReadingsQueryDto) {
    const ctx = catalogContext(req);
    return this.service.listMeterReadings(ctx, q);
  }

  @Post('meter-readings')
  @RequirePermissions(VEHICLE_PERMISSIONS.edit)
  createMeterReading(@Request() req: AuthenticatedRequest, @Body() dto: CreateMeterReadingDto) {
    const ctx = catalogContext(req);
    return this.service.createMeterReading(ctx, dto);
  }

  // ── Geofences ───────────────────────────────────────────────────────────────

  @Get('geofences')
  @RequirePermissions(GEOFENCE_PERMISSIONS.view)
  listGeofences(@Request() req: AuthenticatedRequest, @Query() q: ListGeofencesQueryDto) {
    const ctx = catalogContext(req);
    return this.service.listGeofences(ctx, q);
  }

  @Post('geofences')
  @RequirePermissions(GEOFENCE_PERMISSIONS.create)
  createGeofence(@Request() req: AuthenticatedRequest, @Body() dto: CreateGeofenceDto) {
    const ctx = catalogContext(req);
    return this.service.createGeofence(ctx, r(dto));
  }

  @Patch('geofences/:id')
  @RequirePermissions(GEOFENCE_PERMISSIONS.edit)
  updateGeofence(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateGeofenceDto) {
    const ctx = catalogContext(req);
    return this.service.updateGeofence(ctx, id, r(dto));
  }

  @Delete('geofences/:id')
  @RequirePermissions(GEOFENCE_PERMISSIONS.delete)
  removeGeofence(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    const ctx = catalogContext(req);
    return this.service.removeGeofence(ctx, id);
  }

  // ── Trips ───────────────────────────────────────────────────────────────────

  @Get('trips')
  @RequirePermissions(TRIP_PERMISSIONS.view)
  listTrips(@Request() req: AuthenticatedRequest, @Query() q: ListTripsQueryDto) {
    const ctx = catalogContext(req);
    return this.service.listTrips(ctx, q);
  }

  @Get('trips/:id')
  @RequirePermissions(TRIP_PERMISSIONS.view)
  getTrip(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    const ctx = catalogContext(req);
    return this.service.getTrip(ctx, id);
  }

  // ── Incidents ───────────────────────────────────────────────────────────────

  @Get('incidents')
  @RequirePermissions(FLEET_ALERT_PERMISSIONS.view)
  listIncidents(@Request() req: AuthenticatedRequest, @Query() q: ListIncidentsQueryDto) {
    const ctx = catalogContext(req);
    return this.service.listIncidents(ctx, q);
  }

  @Post('incidents')
  @RequirePermissions(FLEET_ALERT_PERMISSIONS.view)
  createIncident(@Request() req: AuthenticatedRequest, @Body() dto: CreateIncidentDto) {
    const ctx = catalogContext(req);
    return this.service.createIncident(ctx, r(dto));
  }

  @Patch('incidents/:id')
  @RequirePermissions(FLEET_ALERT_PERMISSIONS.view)
  updateIncident(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateIncidentDto) {
    const ctx = catalogContext(req);
    return this.service.updateIncident(ctx, id, r(dto));
  }

  // ── GPS Devices ─────────────────────────────────────────────────────────────

  @Get('gps-devices')
  @RequirePermissions(GPS_DEVICE_PERMISSIONS.view)
  listGpsDevices(@Request() req: AuthenticatedRequest, @Query() q: ListGpsDevicesQueryDto) {
    const ctx = catalogContext(req);
    return this.service.listGpsDevices(ctx, q);
  }

  @Post('gps-devices')
  @RequirePermissions(GPS_DEVICE_PERMISSIONS.create)
  async createGpsDevice(@Request() req: AuthenticatedRequest, @Body() dto: CreateGpsDeviceDto) {
    const ctx = catalogContext(req);
    // Adding a device by its IMEI registers it for this company in the master registry, so its
    // positions are taken as soon as it connects; the first company to register an IMEI keeps it.
    const imei = validateDeviceId(dto.imei ?? '');
    if (!imei) throw new BadRequestException('Enter the full 15-digit IMEI (or the device id the phone app shows)');
    if (await this.registry.resolve(imei)) throw new BadRequestException('This device is already registered');
    const row = await this.service.createGpsDevice(ctx, r({ ...dto, imei }));
    if (!(await this.registry.register(imei, ctx.tenantId, String(row.id), String(row.protocol ?? 'osmand')))) {
      await this.service.removeGpsDevice(ctx, String(row.id));
      throw new BadRequestException('Another company registered this device a moment ago');
    }
    return row;
  }

  @Post('gps-devices/:id/authorize')
  @RequirePermissions(GPS_DEVICE_PERMISSIONS.authorize)
  authorizeGpsDevice(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    const ctx = catalogContext(req);
    return this.service.authorizeGpsDevice(ctx, id);
  }

  @Post('gps-devices/:id/revoke')
  @RequirePermissions(GPS_DEVICE_PERMISSIONS.authorize)
  revokeGpsDevice(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    const ctx = catalogContext(req);
    return this.service.revokeGpsDevice(ctx, id);
  }

  @Delete('gps-devices/:id')
  @RequirePermissions(GPS_DEVICE_PERMISSIONS.delete)
  async removeGpsDevice(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    const ctx = catalogContext(req);
    const removed = await this.service.removeGpsDevice(ctx, id);
    // It can be claimed again (by this company or another).
    const imei = (removed as { imei?: string } | null)?.imei;
    if (imei) await this.registry.release(imei, ctx.tenantId);
    return removed;
  }

  // ── Vehicle types, groups, live map, assignments ─────────────────────────────

  @Get('vehicle-types')
  @RequirePermissions(VEHICLE_PERMISSIONS.view)
  listVehicleTypes(@Request() req: AuthenticatedRequest) {
    return this.service.listVehicleTypes(catalogContext(req));
  }

  @Post('vehicle-types')
  @RequirePermissions(FLEET_SETTINGS_PERMISSIONS.edit)
  createVehicleType(@Request() req: AuthenticatedRequest, @Body() body: { name?: string; icon?: string; category?: string }) {
    if (!String(body?.name ?? '').trim()) throw new BadRequestException('Give the vehicle type a name');
    return this.service.createVehicleType(catalogContext(req), { name: String(body.name).trim().slice(0, 100), icon: body.icon, category: body.category });
  }

  @Get('groups')
  @RequirePermissions(VEHICLE_PERMISSIONS.view)
  listGroups(@Request() req: AuthenticatedRequest) {
    return this.service.listGroups(catalogContext(req));
  }

  @Post('groups')
  @RequirePermissions(FLEET_SETTINGS_PERMISSIONS.edit)
  createGroup(@Request() req: AuthenticatedRequest, @Body() body: { name?: string; description?: string }) {
    if (!String(body?.name ?? '').trim()) throw new BadRequestException('Give the group a name');
    return this.service.createGroup(catalogContext(req), { name: String(body.name).trim().slice(0, 100), description: body.description });
  }

  /** Every vehicle with a known position and its live state (moving / idle / parked / offline). */
  @Get('live-map')
  @RequirePermissions(LIVE_MAP_PERMISSIONS.view)
  liveMap(@Request() req: AuthenticatedRequest) {
    return this.service.liveMap(catalogContext(req));
  }

  @Get('live-map/:vehicleId')
  @RequirePermissions(LIVE_MAP_PERMISSIONS.view)
  liveVehicle(@Request() req: AuthenticatedRequest, @Param('vehicleId', ParseUUIDPipe) vehicleId: string) {
    return this.service.liveVehicle(catalogContext(req), vehicleId);
  }

  @Get('vehicles/:id/tabs')
  @RequirePermissions(VEHICLE_PERMISSIONS.view)
  vehicleTabs(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.vehicles.vehicleTabs(catalogContext(req), id);
  }

  @Get('vehicles/:id/assignments')
  @RequirePermissions(VEHICLE_PERMISSIONS.view)
  assignmentHistory(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.vehicles.assignmentHistory(catalogContext(req), id);
  }

  @Post('vehicles/:id/assign-driver')
  @RequirePermissions(VEHICLE_PERMISSIONS.edit)
  assignDriver(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: { driver_id?: string }) {
    if (!body?.driver_id) throw new BadRequestException('Choose the driver');
    return this.vehicles.assignDriver(catalogContext(req), id, body.driver_id);
  }

  @Post('vehicles/:id/unassign-driver')
  @RequirePermissions(VEHICLE_PERMISSIONS.edit)
  unassignDriver(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.vehicles.unassignDriver(catalogContext(req), id);
  }
}

/** Fleet rental bookings, contracts, inspections, charges and timesheets. */
@Controller('fleet/rental')
@RequireModule('fleet')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class FleetRentalController {
  constructor(private readonly rental: FleetRentalService, private readonly reports: FleetRentalReportsService) {}

  // ── Lists for the rental screens (paged; ?booking_id= for one booking) ─────────

  @Get('contracts')
  @RequirePermissions(RENTAL_CONTRACT_PERMISSIONS.view)
  listContracts(@Request() req: AuthenticatedRequest, @Query() q: Record<string, string>) {
    return this.rental.listContracts(catalogContext(req), q);
  }

  @Get('inspections')
  @RequirePermissions(RENTAL_INSPECTION_PERMISSIONS.view)
  listInspections(@Request() req: AuthenticatedRequest, @Query() q: Record<string, string>) {
    return this.rental.listInspections(catalogContext(req), q);
  }

  @Get('charges')
  @RequirePermissions(RENTAL_PERMISSIONS.view)
  listCharges(@Request() req: AuthenticatedRequest, @Query() q: Record<string, string>) {
    return this.rental.listCharges(catalogContext(req), q);
  }

  /** What returning the vehicle now would charge (late, extra km/hours, fuel, damage, cleaning). */
  @Get('bookings/:id/return-charges')
  @RequirePermissions(RENTAL_PERMISSIONS.view)
  returnCharges(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.rental.calculateReturnCharges(catalogContext(req), id);
  }

  /** Charges for the approved timesheets of an hourly / construction rental. */
  @Post('bookings/:id/bill-timesheets')
  @RequirePermissions(RENTAL_TIMESHEET_PERMISSIONS.approve)
  billTimesheets(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.rental.billApprovedTimesheets(catalogContext(req), id);
  }

  // ── Rental classes and price lists ───────────────────────────────────────────

  @Get('classes')
  @RequirePermissions(RENTAL_PERMISSIONS.view)
  listClasses(@Request() req: AuthenticatedRequest) {
    return this.rental.listClasses(catalogContext(req));
  }

  @Post('classes')
  @RequirePermissions(FLEET_SETTINGS_PERMISSIONS.edit)
  createClass(@Request() req: AuthenticatedRequest, @Body() dto: CreateRentalClassDto) {
    return this.rental.createClass(catalogContext(req), r(dto));
  }

  @Patch('classes/:id')
  @RequirePermissions(FLEET_SETTINGS_PERMISSIONS.edit)
  updateClass(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRentalClassDto) {
    return this.rental.updateClass(catalogContext(req), id, r(dto));
  }

  @Get('price-lists')
  @RequirePermissions(RENTAL_PERMISSIONS.view)
  listPriceLists(@Request() req: AuthenticatedRequest, @Query() q: Record<string, string>) {
    return this.rental.listPriceLists(catalogContext(req), q);
  }

  @Post('price-lists')
  @RequirePermissions(FLEET_SETTINGS_PERMISSIONS.edit)
  createPriceList(@Request() req: AuthenticatedRequest, @Body() dto: CreateRentalPriceListDto) {
    return this.rental.createPriceList(catalogContext(req), r(dto));
  }

  @Patch('price-lists/:id')
  @RequirePermissions(FLEET_SETTINGS_PERMISSIONS.edit)
  updatePriceList(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRentalPriceListDto) {
    return this.rental.updatePriceList(catalogContext(req), id, r(dto));
  }

  @Delete('price-lists/:id')
  @RequirePermissions(FLEET_SETTINGS_PERMISSIONS.edit)
  deletePriceList(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.rental.deletePriceList(catalogContext(req), id);
  }

  // ── Rental reports ─────────────────────────────────────────────────────────

  @Get('reports/utilization')
  @RequirePermissions(FLEET_REPORT_PERMISSIONS.view)
  utilization(@Request() req: AuthenticatedRequest, @Query() q: Record<string, string>) {
    return this.reports.utilizationReport(catalogContext(req), { from: q.from, to: q.to, class_id: q.class_id, branch_id: q.branch_id });
  }

  @Get('reports/revenue')
  @RequirePermissions(FLEET_REPORT_PERMISSIONS.view)
  revenue(@Request() req: AuthenticatedRequest, @Query() q: Record<string, string>) {
    const groupBy = ['class', 'branch', 'month'].includes(q.group_by) ? (q.group_by as 'class' | 'branch' | 'month') : undefined;
    return this.reports.revenueReport(catalogContext(req), { from: q.from, to: q.to, group_by: groupBy });
  }

  @Get('reports/idle')
  @RequirePermissions(FLEET_REPORT_PERMISSIONS.view)
  idle(@Request() req: AuthenticatedRequest, @Query('days') days?: string) {
    return this.reports.idleAssetsReport(catalogContext(req), Math.max(1, Math.min(365, Number(days) || 30)));
  }

  @Get('reports/deposits')
  @RequirePermissions(FLEET_REPORT_PERMISSIONS.view)
  deposits(@Request() req: AuthenticatedRequest) {
    return this.reports.depositsReport(catalogContext(req));
  }

  @Get('reports/damage')
  @RequirePermissions(FLEET_REPORT_PERMISSIONS.view)
  damage(@Request() req: AuthenticatedRequest, @Query() q: Record<string, string>) {
    return this.reports.damageReport(catalogContext(req), { from: q.from, to: q.to });
  }

  @Get('bookings')
  @RequirePermissions(RENTAL_PERMISSIONS.view)
  listBookings(@Request() req: AuthenticatedRequest, @Query() q: ListRentalBookingsQueryDto) {
    const ctx = catalogContext(req);
    return this.rental.listBookings(ctx, r(q));
  }

  @Get('bookings/:id')
  @RequirePermissions(RENTAL_PERMISSIONS.view)
  getBooking(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    const ctx = catalogContext(req);
    return this.rental.getBooking(ctx, id);
  }

  @Post('bookings')
  @RequirePermissions(RENTAL_PERMISSIONS.create)
  createBooking(@Request() req: AuthenticatedRequest, @Body() dto: CreateRentalBookingDto) {
    const ctx = catalogContext(req);
    return this.rental.createBooking(ctx, r(dto));
  }

  @Patch('bookings/:id')
  @RequirePermissions(RENTAL_PERMISSIONS.edit)
  updateBooking(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRentalBookingDto) {
    const ctx = catalogContext(req);
    return this.rental.updateBooking(ctx, id, r(dto));
  }

  @Post('bookings/:id/confirm')
  @RequirePermissions(RENTAL_PERMISSIONS.edit)
  confirmBooking(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    const ctx = catalogContext(req);
    return this.rental.confirmBooking(ctx, id);
  }

  @Post('bookings/:id/cancel')
  @RequirePermissions(RENTAL_PERMISSIONS.edit)
  cancelBooking(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    const ctx = catalogContext(req);
    return this.rental.cancelBooking(ctx, id);
  }

  @Post('bookings/:id/check-out')
  @RequirePermissions(RENTAL_PERMISSIONS.edit)
  checkOut(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: Record<string, unknown>) {
    const ctx = catalogContext(req);
    return this.rental.checkOut(ctx, id, body as never);
  }

  @Post('bookings/:id/check-in')
  @RequirePermissions(RENTAL_PERMISSIONS.edit)
  checkIn(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: Record<string, unknown>) {
    const ctx = catalogContext(req);
    return this.rental.checkIn(ctx, id, body as never);
  }

  @Post('bookings/:id/complete')
  @RequirePermissions(RENTAL_PERMISSIONS.edit)
  completeBooking(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    const ctx = catalogContext(req);
    return this.rental.completeBooking(ctx, id);
  }

  @Delete('bookings/:id')
  @RequirePermissions(RENTAL_PERMISSIONS.delete)
  removeBooking(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    const ctx = catalogContext(req);
    return this.rental.removeBooking(ctx, id);
  }

  @Post('contracts')
  @RequirePermissions(RENTAL_CONTRACT_PERMISSIONS.create)
  createContract(@Request() req: AuthenticatedRequest, @Body() dto: CreateRentalContractDto) {
    const ctx = catalogContext(req);
    return this.rental.createContract(ctx, dto.booking_id, dto);
  }

  @Get('contracts/:bookingId')
  @RequirePermissions(RENTAL_CONTRACT_PERMISSIONS.view)
  getContract(@Request() req: AuthenticatedRequest, @Param('bookingId', ParseUUIDPipe) bookingId: string) {
    const ctx = catalogContext(req);
    return this.rental.getContract(ctx, bookingId);
  }

  @Post('inspections')
  @RequirePermissions(RENTAL_INSPECTION_PERMISSIONS.create)
  createInspection(@Request() req: AuthenticatedRequest, @Body() dto: CreateRentalInspectionDto) {
    const ctx = catalogContext(req);
    return this.rental.createInspection(ctx, r(dto));
  }

  @Post('charges')
  @RequirePermissions(RENTAL_PERMISSIONS.create)
  createCharge(@Request() req: AuthenticatedRequest, @Body() dto: CreateRentalChargeDto) {
    const ctx = catalogContext(req);
    return this.rental.createCharge(ctx, r(dto));
  }

  @Get('timesheets')
  @RequirePermissions(RENTAL_TIMESHEET_PERMISSIONS.view)
  listTimesheets(@Request() req: AuthenticatedRequest, @Query() q: ListRentalTimesheetsQueryDto) {
    const ctx = catalogContext(req);
    return this.rental.listTimesheets(ctx, r(q));
  }

  @Post('timesheets')
  @RequirePermissions(RENTAL_TIMESHEET_PERMISSIONS.create)
  createTimesheet(@Request() req: AuthenticatedRequest, @Body() dto: CreateRentalTimesheetDto) {
    const ctx = catalogContext(req);
    return this.rental.createTimesheet(ctx, dto.booking_id, r(dto));
  }

  @Post('timesheets/:id/approve')
  @RequirePermissions(RENTAL_TIMESHEET_PERMISSIONS.approve)
  approveTimesheet(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    const ctx = catalogContext(req);
    return this.rental.approveTimesheet(ctx, id);
  }
}

/** Fleet module settings. */
@Controller('fleet/settings')
@RequireModule('fleet')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class FleetSettingsController {
  constructor(private readonly service: FleetService) {}

  @Get()
  @RequirePermissions(FLEET_SETTINGS_PERMISSIONS.view)
  get(@Request() req: AuthenticatedRequest) {
    const ctx = catalogContext(req);
    return this.service.getSettings(ctx);
  }

  @Put()
  @RequirePermissions(FLEET_SETTINGS_PERMISSIONS.edit)
  update(@Request() req: AuthenticatedRequest, @Body() dto: UpdateFleetSettingsDto) {
    const ctx = catalogContext(req);
    return this.service.updateSettings(ctx, r(dto));
  }
}
