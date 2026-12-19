import { Type } from 'class-transformer';
import {
  ArrayMaxSize, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID,
  Max, MaxLength, Min, ValidateNested,
} from 'class-validator';

// ── Enums for validation ─────────────────────────────────────────────────────
const POWERTRAINS = ['petrol', 'diesel', 'electric', 'hybrid', 'plugin_hybrid', 'cng_lpg'] as const;
const METER_TYPES = ['odometer', 'engine_hours', 'both'] as const;
const DRIVER_STATUSES = ['active', 'suspended', 'inactive'] as const;
const DOC_TYPES = ['registration', 'insurance', 'inspection', 'road_fund', 'operating_licence', 'permit', 'other'] as const;
const DOC_STATUSES = ['valid', 'expiring_soon', 'expired', 'missing'] as const;
const READING_TYPES = ['odometer', 'engine_hours'] as const;
const READING_SOURCES = ['manual', 'gps', 'can'] as const;
const COST_TYPES = ['fuel', 'maintenance', 'insurance', 'fines', 'toll', 'parking', 'other'] as const;
const ALERT_SEVERITIES = ['critical', 'high', 'medium', 'low', 'info'] as const;
const INCIDENT_TYPES = ['accident', 'fine', 'violation', 'complaint', 'other'] as const;
const INCIDENT_STATUSES = ['open', 'investigating', 'resolved', 'closed'] as const;
const BOOKING_STATUSES = ['draft', 'confirmed', 'checked_out', 'checked_in', 'completed', 'cancelled'] as const;
const INSPECTION_TYPES = ['check_out', 'check_in'] as const;
const CHARGE_TYPES = ['rental', 'extra_km', 'extra_hours', 'late_return', 'fuel', 'damage', 'cleaning', 'fine', 'deposit', 'deposit_refund', 'other'] as const;
const GEOFENCE_TYPES = ['circle', 'polygon'] as const;
const VEHICLE_CATEGORIES = ['vehicle', 'construction', 'agriculture', 'other'] as const;

// ── Vehicles ─────────────────────────────────────────────────────────────────
export class CreateVehicleDto {
  @IsOptional() @IsUUID() type_id?: string;
  @IsOptional() @IsUUID() group_id?: string;
  @IsOptional() @IsString() @MaxLength(30) plate?: string;
  @IsOptional() @IsString() @MaxLength(17) vin?: string;
  @IsOptional() @IsString() @MaxLength(50) engine_number?: string;
  @IsOptional() @IsString() @MaxLength(100) make?: string;
  @IsOptional() @IsString() @MaxLength(100) model?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1900) @Max(2100) year?: number;
  @IsOptional() @IsString() @MaxLength(50) color?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) seats?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) payload_kg?: number;
  @IsOptional() @IsIn(POWERTRAINS) powertrain?: string;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) tank_capacity_litres?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) battery_capacity_kwh?: number;
  @IsOptional() @IsString() @MaxLength(30) tyre_size?: string;
  @IsOptional() @IsIn(METER_TYPES) meter_type?: string;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) current_odometer_km?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) current_engine_hours?: number;
  @IsOptional() @IsDateString() purchase_date?: string;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) purchase_price?: number;
  @IsOptional() @IsUUID() driver_id?: string;
  @IsOptional() @IsString() @MaxLength(255) department?: string;
  @IsOptional() @IsUUID() company_id?: string;
  @IsOptional() @IsUUID() branch_id?: string;
}

export class UpdateVehicleDto extends CreateVehicleDto {}

export class ArchiveVehicleDto {
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

export class ListVehiclesQueryDto {
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @IsIn(['active', 'archived']) status?: string;
  @IsOptional() @IsUUID() type_id?: string;
  @IsOptional() @IsUUID() group_id?: string;
  @IsOptional() @IsIn(POWERTRAINS) powertrain?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
}

// ── Vehicle Types ────────────────────────────────────────────────────────────
export class CreateVehicleTypeDto {
  @IsString() @MaxLength(100) name!: string;
  @IsOptional() @IsString() @MaxLength(100) icon?: string;
  @IsOptional() @IsIn(VEHICLE_CATEGORIES) category?: string;
}

export class UpdateVehicleTypeDto extends CreateVehicleTypeDto {}

// ── Groups ───────────────────────────────────────────────────────────────────
export class CreateGroupDto {
  @IsString() @MaxLength(100) name!: string;
  @IsOptional() @IsString() @MaxLength(2000) description?: string;
  @IsOptional() @IsUUID() company_id?: string;
  @IsOptional() @IsUUID() branch_id?: string;
}

export class UpdateGroupDto extends CreateGroupDto {}

// ── Drivers ──────────────────────────────────────────────────────────────────
export class CreateDriverDto {
  @IsOptional() @IsUUID() contact_id?: string;
  @IsOptional() @IsUUID() employee_id?: string;
  @IsOptional() @IsString() @MaxLength(50) licence_number?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) licence_classes?: string[];
  @IsOptional() @IsDateString() licence_expiry?: string;
  @IsOptional() @IsIn(DRIVER_STATUSES) status?: string;
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;
  @IsOptional() @IsUUID() company_id?: string;
  @IsOptional() @IsUUID() branch_id?: string;
}

export class UpdateDriverDto extends CreateDriverDto {}

export class ListDriversQueryDto {
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @IsIn(DRIVER_STATUSES) status?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
}

// ── Documents ────────────────────────────────────────────────────────────────
export class CreateDocumentDto {
  @IsOptional() @IsUUID() vehicle_id?: string;
  @IsOptional() @IsUUID() driver_id?: string;
  @IsIn(DOC_TYPES) document_type!: string;
  @IsString() @MaxLength(255) name!: string;
  @IsOptional() @IsDateString() expiry_date?: string;
  @IsOptional() @IsString() file_url?: string;
  @IsOptional() @IsString() @MaxLength(255) file_name?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) file_size?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(365) alert_days_before?: number;
  @IsOptional() @IsIn(DOC_STATUSES) status?: string;
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;
}

export class UpdateDocumentDto extends CreateDocumentDto {}

export class ListDocumentsQueryDto {
  @IsOptional() @IsUUID() vehicle_id?: string;
  @IsOptional() @IsUUID() driver_id?: string;
  @IsOptional() @IsIn(DOC_TYPES) document_type?: string;
  @IsOptional() @IsIn(DOC_STATUSES) status?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
}

// ── Meter Readings ───────────────────────────────────────────────────────────
export class CreateMeterReadingDto {
  @IsUUID() vehicle_id!: string;
  @IsIn(READING_TYPES) reading_type!: string;
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) value!: number;
  @IsOptional() @IsIn(READING_SOURCES) source?: string;
  @IsOptional() @IsDateString() recorded_at?: string;
}

export class ListMeterReadingsQueryDto {
  @IsOptional() @IsUUID() vehicle_id?: string;
  @IsOptional() @IsIn(READING_TYPES) reading_type?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
}

// ── Fuel Logs ────────────────────────────────────────────────────────────────
export class CreateFuelLogDto {
  @IsUUID() vehicle_id!: string;
  @IsOptional() @IsUUID() driver_id?: string;
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) litres!: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) price_per_litre?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) total_cost?: number;
  @IsOptional() @IsString() @MaxLength(255) station?: string;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) odometer_km?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) engine_hours?: number;
  @IsOptional() @IsString() receipt_url?: string;
  @IsOptional() @IsString() @MaxLength(255) receipt_file_name?: string;
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;
  @IsOptional() @IsDateString() logged_at?: string;
}

export class UpdateFuelLogDto extends CreateFuelLogDto {}

export class ListFuelLogsQueryDto {
  @IsOptional() @IsUUID() vehicle_id?: string;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
}

// ── EV Charging Sessions ─────────────────────────────────────────────────────
export class CreateEvChargingDto {
  @IsUUID() vehicle_id!: string;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) start_soc?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) end_soc?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) kwh?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) cost?: number;
  @IsOptional() @IsString() @MaxLength(255) location?: string;
  @IsOptional() @IsDateString() started_at?: string;
  @IsOptional() @IsDateString() ended_at?: string;
}

export class UpdateEvChargingDto extends CreateEvChargingDto {}

export class ListEvChargingQueryDto {
  @IsOptional() @IsUUID() vehicle_id?: string;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
}

// ── Maintenance Plans ────────────────────────────────────────────────────────
export class CreateMaintenancePlanDto {
  @IsUUID() vehicle_id!: string;
  @IsString() @MaxLength(255) name!: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) trigger_days?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(1) trigger_km?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(1) trigger_hours?: number;
}

export class UpdateMaintenancePlanDto extends CreateMaintenancePlanDto {}

// ── Service Logs ─────────────────────────────────────────────────────────────
export class CreateServiceLogDto {
  @IsUUID() vehicle_id!: string;
  @IsOptional() @IsUUID() plan_id?: string;
  @IsDateString() service_date!: string;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) odometer_km?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) engine_hours?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) cost?: number;
  @IsOptional() @IsString() @MaxLength(255) workshop?: string;
  @IsOptional() @IsString() @MaxLength(255) technician?: string;
  @IsOptional() @IsString() @MaxLength(5000) parts_description?: string;
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;
}

// ── Costs ────────────────────────────────────────────────────────────────────
export class CreateCostDto {
  @IsUUID() vehicle_id!: string;
  @IsIn(COST_TYPES) cost_type!: string;
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) amount!: number;
  @IsOptional() @IsString() @MaxLength(2000) description?: string;
  @IsOptional() @IsDateString() date?: string;
}

export class UpdateCostDto extends CreateCostDto {}

export class ListCostsQueryDto {
  @IsOptional() @IsUUID() vehicle_id?: string;
  @IsOptional() @IsIn(COST_TYPES) cost_type?: string;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
}

// ── Alerts ───────────────────────────────────────────────────────────────────
export class AcknowledgeAlertDto {
  @IsOptional() @IsString() @MaxLength(500) notes?: string;
}

export class ResolveAlertDto {
  @IsOptional() @IsString() @MaxLength(500) notes?: string;
}

export class ListAlertsQueryDto {
  @IsOptional() @IsUUID() vehicle_id?: string;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @IsString() @MaxLength(50) alert_type?: string;
  @IsOptional() @IsIn(ALERT_SEVERITIES) severity?: string;
  @IsOptional() @IsIn(['active', 'acknowledged', 'resolved']) status?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
}

// ── Incidents ────────────────────────────────────────────────────────────────
export class CreateIncidentDto {
  @IsOptional() @IsUUID() vehicle_id?: string;
  @IsOptional() @IsUUID() driver_id?: string;
  @IsIn(INCIDENT_TYPES) incident_type!: string;
  @IsOptional() @IsString() @MaxLength(5000) description?: string;
  @IsOptional() @IsDateString() date?: string;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) cost?: number;
  @IsOptional() @IsIn(INCIDENT_STATUSES) status?: string;
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;
}

export class UpdateIncidentDto extends CreateIncidentDto {}

export class ListIncidentsQueryDto {
  @IsOptional() @IsUUID() vehicle_id?: string;
  @IsOptional() @IsIn(INCIDENT_STATUSES) status?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
}

// ── Settings ─────────────────────────────────────────────────────────────────
export class UpdateFleetSettingsDto {
  @IsString() @MaxLength(100) key!: string;
  value!: unknown;
}

// ── GPS Devices ─────────────────────────────────────────────────────────────
export class CreateGpsDeviceDto {
  /** 15-digit IMEI, or the device's own id (phone app: PHONE-<user id>). */
  @IsOptional() @IsString() @MaxLength(64) imei?: string;
  @IsOptional() @IsString() @MaxLength(100) name?: string;
  @IsOptional() @IsString() @MaxLength(1000) notes?: string;
  @IsOptional() @IsString() @MaxLength(50) serial?: string;
  @IsOptional() @IsString() @MaxLength(100) model?: string;
  @IsOptional() @IsString() @MaxLength(50) protocol?: string;
  @IsOptional() @IsUUID() vehicle_id?: string;
  @IsOptional() @IsString() @MaxLength(30) sim_number?: string;
  @IsOptional() @IsString() @MaxLength(100) sim_carrier?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(86400) reporting_interval_seconds?: number;
  @IsOptional() @IsUUID() company_id?: string;
  @IsOptional() @IsUUID() branch_id?: string;
}

export class ListGpsDevicesQueryDto {
  @IsOptional() @IsUUID() vehicle_id?: string;
  @IsOptional() @IsIn(['pending', 'authorized', 'revoked']) status?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
}

// ── Geofences ────────────────────────────────────────────────────────────────
export class CreateGeofenceDto {
  @IsString() @MaxLength(255) name!: string;
  @IsIn(GEOFENCE_TYPES) type!: string;
  @IsOptional() geometry?: unknown;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) radius_meters?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) speed_limit?: number;
  @IsOptional() @IsArray() @IsUUID(undefined, { each: true }) assigned_vehicles?: string[];
  @IsOptional() @IsArray() @IsUUID(undefined, { each: true }) assigned_groups?: string[];
  @IsOptional() time_window?: unknown;
  @IsOptional() @IsBoolean() is_active?: boolean;
  @IsOptional() @IsUUID() company_id?: string;
  @IsOptional() @IsUUID() branch_id?: string;
}

export class UpdateGeofenceDto extends CreateGeofenceDto {}

export class ListGeofencesQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
}

// ── Rental Bookings ──────────────────────────────────────────────────────────
export class CreateBookingDto {
  @IsOptional() @IsUUID() vehicle_id?: string;
  @IsOptional() @IsUUID() class_id?: string;
  @IsUUID() customer_id!: string;
  @IsOptional() @IsUUID() branch_id_pickup?: string;
  @IsOptional() @IsUUID() branch_id_return?: string;
  @IsDateString() start_date!: string;
  @IsDateString() end_date!: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(48) buffer_hours?: number;
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;
}

export class UpdateBookingDto extends CreateBookingDto {}

export class ListBookingsQueryDto {
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @IsIn(BOOKING_STATUSES) status?: string;
  @IsOptional() @IsUUID() customer_id?: string;
  @IsOptional() @IsUUID() vehicle_id?: string;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
}

// ── Rental Contracts ─────────────────────────────────────────────────────────
export class CreateContractDto {
  @IsUUID() booking_id!: string;
  @IsOptional() @IsString() @MaxLength(10000) terms?: string;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) deposit_amount?: number;
  @IsOptional() @IsBoolean() driver_licence_verified?: boolean;
}

// ── Rental Inspections ───────────────────────────────────────────────────────
export class CreateInspectionDto {
  @IsUUID() booking_id!: string;
  @IsIn(INSPECTION_TYPES) inspection_type!: string;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) odometer_km?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) engine_hours?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) fuel_level?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) charge_level?: number;
  @IsOptional() @IsString() @MaxLength(5000) damage_notes?: string;
  @IsOptional() photos?: unknown;
  @IsOptional() accessories?: unknown;
  @IsOptional() @IsString() customer_signature_url?: string;
  @IsOptional() @IsString() staff_signature_url?: string;
}

// ── Rental Charges ───────────────────────────────────────────────────────────
export class CreateChargeDto {
  @IsUUID() booking_id!: string;
  @IsIn(CHARGE_TYPES) charge_type!: string;
  @IsOptional() @IsString() @MaxLength(500) description?: string;
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) amount!: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) quantity?: number;
}

// ── Rental Timesheets ────────────────────────────────────────────────────────
export class CreateTimesheetDto {
  @IsUUID() booking_id!: string;
  @IsOptional() @IsUUID() vehicle_id?: string;
  @IsOptional() @IsUUID() operator_id?: string;
  @IsDateString() date!: string;
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) hours!: number;
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;
}

export class ApproveTimesheetDto {
  @IsOptional() @IsString() approved_by_customer?: string;
  @IsOptional() @IsString() customer_signature_url?: string;
}

// ── Rental Price Lists ───────────────────────────────────────────────────────
export class CreateRentalPriceListDto {
  @IsUUID() class_id!: string;
  @IsOptional() @IsUUID() customer_id?: string;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) rate_hour?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) rate_half_day?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) rate_day?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) rate_week?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) rate_month?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) rate_per_km?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) included_km_per_day?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) included_hours_per_day?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) overage_rate_km?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) overage_rate_hour?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) weekend_surcharge_pct?: number;
  @IsOptional() @IsBoolean() with_operator?: boolean;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) standby_rate_hour?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) mobilization_fee?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) demobilization_fee?: number;
  @IsOptional() @IsIn(['owner', 'customer']) fuel_responsibility?: string;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) minimum_hours_per_day?: number;
  @IsOptional() @IsDateString() valid_from?: string;
  @IsOptional() @IsDateString() valid_to?: string;
}

export class UpdateRentalPriceListDto extends CreateRentalPriceListDto {}

// ── Rental Classes ───────────────────────────────────────────────────────────
export class CreateRentalClassDto {
  @IsString() @MaxLength(255) name!: string;
  @IsOptional() @IsString() @MaxLength(2000) description?: string;
  @IsOptional() @IsUUID() vehicle_type_id?: string;
  @IsOptional() photo_urls?: unknown;
  @IsOptional() specs?: unknown;
}

export class UpdateRentalClassDto extends CreateRentalClassDto {}

// ── Maintenance query DTOs ───────────────────────────────────────────────────
export class ListMaintenanceQueryDto {
  @IsOptional() @IsUUID() vehicle_id?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
}

export class ListServiceLogsQueryDto {
  @IsOptional() @IsUUID() vehicle_id?: string;
  @IsOptional() @IsUUID() plan_id?: string;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
}

// ── Rental Timesheets query ─────────────────────────────────────────────────
export class ListRentalTimesheetsQueryDto {
  @IsOptional() @IsUUID() booking_id?: string;
  @IsOptional() @IsUUID() vehicle_id?: string;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
}

// ── Trips ────────────────────────────────────────────────────────────────────
export class ListTripsQueryDto {
  @IsOptional() @IsUUID() vehicle_id?: string;
  @IsOptional() @IsUUID() driver_id?: string;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
}

// ── Controller-compatible aliases ────────────────────────────────────────────
export { CreateBookingDto as CreateRentalBookingDto };
export { UpdateBookingDto as UpdateRentalBookingDto };
export { ListBookingsQueryDto as ListRentalBookingsQueryDto };
export { CreateContractDto as CreateRentalContractDto };
export { CreateInspectionDto as CreateRentalInspectionDto };
export { CreateChargeDto as CreateRentalChargeDto };
export { CreateTimesheetDto as CreateRentalTimesheetDto };

// ── Vehicle history and fleet report ─────────────────────────────────────────
/** [from, to) instants; without them the last 24 hours. tz (IANA) groups the per-day totals. */
export class HistoryRangeQueryDto {
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @IsString() @MaxLength(64) tz?: string;
  /** Shortest stop counted (minutes). */
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(1440) min_minutes?: number;
}

export class HistoryRouteQueryDto extends HistoryRangeQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(2) @Max(5000) max_points?: number;
}

export class HistoryTimelineQueryDto extends HistoryRangeQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1000) limit?: number;
}

export class TripRouteQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(2) @Max(5000) max_points?: number;
}

export class FleetReportQueryDto extends HistoryRangeQueryDto {
  @IsOptional() @IsUUID() group_id?: string;
  @IsOptional() @IsUUID() vehicle_id?: string;
}
