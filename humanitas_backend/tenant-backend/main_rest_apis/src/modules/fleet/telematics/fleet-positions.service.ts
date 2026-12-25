import { Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Cron } from '@nestjs/schedule';
import { DatabaseService } from '../../database/database.service';
import { errorMessage } from '../../../common/errors';
import { FleetGeofenceService } from './fleet-geofence.service';
import { FleetRegistryService } from './fleet-registry.service';

/** Position data received from any telematics source. */
export interface PositionData {
  latitude: number;
  longitude: number;
  speed: number;        // km/h
  course?: number;      // degrees 0-360
  bearing?: number;     // alias for course (from some protocols)
  altitude: number;     // meters
  accuracy?: number | null;
  timestamp?: Date;
  fix_time?: Date;      // alias for timestamp (from ingestion controllers)
  device_time?: Date | null;
  server_time?: Date;
  /** Free-form attributes from the device (ignition, fuel, battery, etc.) */
  attributes?: Record<string, unknown>;
  /** Flattened fields — the ingestion controllers pass these directly */
  ignition?: boolean | null;
  fuel_level?: number | null;
  battery_level?: number | null;
  satellites?: number | null;
  raw_attributes?: Record<string, unknown>;
}

/** Alert types emitted by position processing. */
export type FleetAlertType =
  | 'speeding'
  | 'harsh_braking'
  | 'harsh_acceleration'
  | 'idling'
  | 'geofence_enter'
  | 'geofence_exit'
  | 'low_fuel'
  | 'low_battery'
  | 'offline'
  | 'sos';

export type AlertSeverity = 'info' | 'warning' | 'critical';

/** Current vehicle state row from fleet_vehicle_state. */
export interface VehicleState {
  vehicle_id: string;
  device_id: string | null;
  latitude: number | null;
  longitude: number | null;
  speed: number;
  course: number;
  altitude: number;
  ignition: boolean;
  fuel_level: number | null;
  battery_level: number | null;
  satellites: number | null;
  odometer: number;
  last_position_at: Date | null;
  trip_id: string | null;
  idle_since: Date | null;
  updated_at: Date | null;
}

// ── Default thresholds (overridden by fleet_settings per tenant) ──
const DEFAULT_SPEED_LIMIT_KMH = 120;
const DEFAULT_IDLE_THRESHOLD_SECONDS = 300;   // 5 minutes
const DEFAULT_LOW_FUEL_PCT = 15;
const DEFAULT_LOW_BATTERY_PCT = 20;
const DEFAULT_TRIP_END_IDLE_SECONDS = 300;    // 5 minutes idle = trip ends

/** Earth radius in kilometres. */
const EARTH_RADIUS_KM = 6371;

/** Haversine distance between two lat/lon points, in km. */
export function haversineKm(
  lat1: number, lon1: number,
  lat2: number, lon2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

@Injectable()
export class FleetPositionsService implements OnModuleInit {
  private readonly logger = new Logger(FleetPositionsService.name);

  constructor(
    @InjectDataSource() private readonly masterDataSource: DataSource,
    private readonly databaseService: DatabaseService,
    @Optional() private readonly geofences?: FleetGeofenceService,
    @Optional() private readonly registry?: FleetRegistryService,
  ) {}

  // ── Startup: create partitions for all tenants ─────────────────
  async onModuleInit(): Promise<void> {
    // Run in background so it doesn't block startup
    this.ensureAllPartitions().catch((err: unknown) => {
      this.logger.warn(`Partition creation on startup skipped: ${errorMessage(err)}`);
    });
  }

  /** Create partitions for all active tenants. */
  private async ensureAllPartitions(): Promise<void> {
    // Only tenants that use fleet tracking; without the registry (tests) every active tenant.
    const tenantIds: string[] = this.registry
      ? await this.registry.fleetTenantIds()
      : ((await this.masterDataSource.query(`SELECT id FROM tenants WHERE is_active = true`)) ?? []).map((t: { id: string }) => String(t.id));
    for (const tenantId of tenantIds) {
      const tenant = { id: tenantId };
      try {
        const conn = await this.databaseService.getTenantConnectionById(tenant.id);
        // Check fleet_positions table exists before creating partitions
        const tableCheck = await conn.query(
          `SELECT 1 FROM information_schema.tables WHERE table_name = 'fleet_positions' LIMIT 1`,
        );
        if (tableCheck?.length) {
          await this.createPartitions(conn);
        }
      } catch (err: unknown) {
        this.logger.debug(
          `Partition creation skipped for tenant ${tenant.id}: ${errorMessage(err)}`,
        );
      }
    }
  }

  /** Monthly cron to ensure future partitions exist. */
  @Cron('0 0 1 * *') // 1st of each month at midnight
  async cronCreatePartitions(): Promise<void> {
    await this.ensureAllPartitions();
  }

  // ────────────────────────────────────────────────────────────────
  // 1. Store position + update vehicle state
  // ────────────────────────────────────────────────────────────────

  /**
   * Inserts a position row into the partitioned fleet_positions table and
   * upserts fleet_vehicle_state to reflect the latest telemetry.
   * Returns the previous vehicle state (or null for the first position).
   */
  async storePosition(
    conn: DataSource,
    deviceId: string,
    vehicleId: string | null,
    position: PositionData,
    tenantId?: string,
  ): Promise<VehicleState | null> {
    // Read previous state before writing the new one
    const prevState = vehicleId ? await this.getVehicleState(conn, vehicleId) : null;

    // Resolve the effective timestamp (supports both timestamp and fix_time)
    const effectiveTimestamp = position.timestamp ?? position.fix_time ?? new Date();
    // Resolve course (some protocols call it bearing)
    const effectiveCourse = position.course ?? position.bearing ?? 0;

    // Resolve telemetry fields — support both attributes-based and flattened form
    const attrs = position.attributes ?? position.raw_attributes ?? {};
    const ignition = position.ignition != null
      ? Boolean(position.ignition)
      : Boolean(attrs.ignition ?? attrs.io239 ?? false);
    // Phones and simple trackers send no ignition: a stop then counts from the first stationary position.
    const ignitionKnown = position.ignition != null || attrs.ignition != null || attrs.io239 != null;
    const fuelLevel = position.fuel_level != null
      ? Number(position.fuel_level)
      : (attrs.fuel_level != null ? Number(attrs.fuel_level)
        : (attrs.io9 != null ? Number(attrs.io9) : null));
    const batteryLevel = position.battery_level != null
      ? Number(position.battery_level)
      : (attrs.battery_level != null ? Number(attrs.battery_level)
        : (attrs.io66 != null ? Number(attrs.io66) : null));
    const satellites = position.satellites != null
      ? Number(position.satellites)
      : (attrs.satellites != null ? Number(attrs.satellites)
        : (attrs.io24 != null ? Number(attrs.io24) : null));

    // Positions belong to a vehicle: a device that is not bound stores nothing.
    if (!vehicleId) return prevState;

    // Insert position (fleet_positions is partitioned by fix_time); company/branch follow the vehicle.
    await conn.query(
      `INSERT INTO fleet_positions
         (device_id, vehicle_id, fix_time, lat, lon, altitude, speed, bearing, satellites, hdop, ignition, fuel_level, battery_level, raw,
          company_id, branch_id)
       SELECT $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, v.company_id, v.branch_id
         FROM fleet_vehicles v WHERE v.id = $2`,
      [
        deviceId,
        vehicleId,
        effectiveTimestamp,
        position.latitude,
        position.longitude,
        position.altitude ?? null,
        position.speed,
        effectiveCourse,
        satellites,
        position.accuracy ?? null,
        ignition,
        fuelLevel,
        batteryLevel,
        JSON.stringify(attrs),
      ],
    );

    // Upsert fleet_vehicle_state only when bound to a vehicle
    if (vehicleId) {
      // Calculate new odometer: previous + haversine distance
      let deltaKm = 0;
      if (
        prevState &&
        prevState.latitude != null &&
        prevState.longitude != null &&
        position.speed > 1 // ignore GPS jitter when stationary
      ) {
        deltaKm = haversineKm(
          Number(prevState.latitude), Number(prevState.longitude),
          position.latitude, position.longitude,
        );
        // Discard implausible jumps (> 10 km in one interval — likely GPS glitch)
        if (deltaKm > 10) deltaKm = 0;
      }
      const prevOdometer = prevState ? Number(prevState.odometer || 0) : 0;
      const newOdometer = prevOdometer + deltaKm;

      // Determine idle_since
      let idleSince: Date | null = null;
      if (position.speed < 2 && (ignition || !ignitionKnown)) {
        // Vehicle stationary with ignition on (or no ignition signal): idling
        idleSince = prevState?.idle_since ?? effectiveTimestamp;
      }

      // Live status for the map: moving above 2 km/h, idle with the ignition on, else parked.
      const liveStatus = position.speed > 2 ? 'moving' : ignition ? 'idle' : 'parked';
      await conn.query(
        `INSERT INTO fleet_vehicle_state
           (vehicle_id, device_id, lat, lon, speed, bearing, altitude,
            ignition, fuel_level, battery_level, satellites, odometer_km,
            last_position_at, current_trip_id, idle_since, status, company_id, branch_id, updated_at)
         SELECT $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16::fleet_vehicle_live_status, v.company_id, v.branch_id, NOW()
           FROM fleet_vehicles v WHERE v.id = $1
         ON CONFLICT (vehicle_id) DO UPDATE SET
           device_id = EXCLUDED.device_id,
           lat = EXCLUDED.lat,
           lon = EXCLUDED.lon,
           speed = EXCLUDED.speed,
           bearing = EXCLUDED.bearing,
           altitude = EXCLUDED.altitude,
           ignition = EXCLUDED.ignition,
           fuel_level = COALESCE(EXCLUDED.fuel_level, fleet_vehicle_state.fuel_level),
           battery_level = COALESCE(EXCLUDED.battery_level, fleet_vehicle_state.battery_level),
           satellites = COALESCE(EXCLUDED.satellites, fleet_vehicle_state.satellites),
           odometer_km = EXCLUDED.odometer_km,
           last_position_at = EXCLUDED.last_position_at,
           idle_since = EXCLUDED.idle_since,
           status = EXCLUDED.status,
           updated_at = NOW()`,
        [
          vehicleId,
          deviceId,
          position.latitude,
          position.longitude,
          position.speed,
          effectiveCourse,
          position.altitude,
          ignition,
          fuelLevel,
          batteryLevel,
          satellites,
          newOdometer,
          effectiveTimestamp,
          prevState?.trip_id ?? null,
          idleSince,
          liveStatus,
        ],
      );
    }

    if (vehicleId) await this.afterPosition(conn, deviceId, vehicleId, position, prevState, tenantId ?? '');
    return prevState;
  }

  /**
   * Trips, threshold alerts and geofences for one stored position. Each step is isolated:
   * a failure is logged and never stops the ingestion of the position itself.
   */
  private async afterPosition(
    conn: DataSource,
    deviceId: string,
    vehicleId: string,
    position: PositionData,
    prevState: VehicleState | null,
    tenantId: string,
  ): Promise<void> {
    const steps: Array<[string, () => Promise<unknown>]> = [
      ['trip', () => this.detectTrip(conn, vehicleId, deviceId, position, prevState, null, null)],
      ['alerts', () => this.processAlerts(conn, vehicleId, { ...position, _device_id: deviceId } as PositionData, prevState, tenantId)],
    ];
    if (this.geofences) {
      const geofences = this.geofences;
      steps.push(['geofences', () => geofences.processGeofenceCheck(conn, vehicleId, position.latitude, position.longitude,
        position.speed, null, null, tenantId, deviceId)]);
    }
    for (const [name, run] of steps) {
      try {
        await run();
      } catch (err: unknown) {
        this.logger.warn(`Fleet ${name} processing failed for vehicle ${vehicleId}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  // ────────────────────────────────────────────────────────────────
  // 2. Alert processing
  // ────────────────────────────────────────────────────────────────

  /**
   * Checks position against thresholds and inserts fleet_alerts rows.
   * Returns the list of alerts generated.
   */
  async processAlerts(
    conn: DataSource,
    vehicleId: string,
    position: PositionData,
    prevState: VehicleState | null,
    tenantId: string,
  ): Promise<Array<{ alert_type: FleetAlertType; severity: AlertSeverity; message: string }>> {
    const alerts: Array<{ alert_type: FleetAlertType; severity: AlertSeverity; message: string }> = [];

    // Load tenant thresholds (fleet_settings)
    const thresholds = await this.loadThresholds(conn, tenantId);
    const speedLimit = thresholds.speed_limit_kmh ?? DEFAULT_SPEED_LIMIT_KMH;
    const idleThreshold = thresholds.idle_threshold_seconds ?? DEFAULT_IDLE_THRESHOLD_SECONDS;
    const lowFuelPct = thresholds.low_fuel_pct ?? DEFAULT_LOW_FUEL_PCT;
    const lowBatteryPct = thresholds.low_battery_pct ?? DEFAULT_LOW_BATTERY_PCT;

    const alertAttrs = position.attributes ?? position.raw_attributes ?? {};
    const alertIgnition = position.ignition != null ? Boolean(position.ignition) : Boolean(alertAttrs.ignition ?? false);
    const alertFuelLevel = position.fuel_level ?? (alertAttrs.fuel_level != null ? Number(alertAttrs.fuel_level) : null);
    const alertBatteryLevel = position.battery_level ?? (alertAttrs.battery_level != null ? Number(alertAttrs.battery_level) : null);
    const deviceId = (position as PositionData & { _device_id?: string })._device_id ?? prevState?.device_id ?? null;
    const alertTimestamp = position.timestamp ?? position.fix_time ?? new Date();

    // Speeding
    if (position.speed > speedLimit) {
      alerts.push({
        alert_type: 'speeding',
        severity: position.speed > speedLimit * 1.3 ? 'critical' : 'warning',
        message: `Vehicle exceeding speed limit: ${position.speed.toFixed(1)} km/h (limit: ${speedLimit} km/h)`,
      });
      await this.insertAlert(conn, vehicleId, deviceId, 'speeding',
        position.speed > speedLimit * 1.3 ? 'critical' : 'warning',
        `Vehicle exceeding speed limit: ${position.speed.toFixed(1)} km/h (limit: ${speedLimit} km/h)`,
        position, speedLimit, position.speed);
    }

    // Harsh braking/acceleration: a 30 km/h change between two positions at most 10 seconds apart.
    const gapSecs = prevState?.last_position_at
      ? (alertTimestamp.getTime() - new Date(prevState.last_position_at).getTime()) / 1000
      : Infinity;
    const closeInTime = gapSecs >= 0 && gapSecs <= 10;

    // Harsh braking (speed drop > 30 km/h between consecutive positions)
    if (prevState && closeInTime && Number(prevState.speed) - position.speed > 30) {
      const decel = Number(prevState.speed) - position.speed;
      alerts.push({
        alert_type: 'harsh_braking',
        severity: 'warning',
        message: `Harsh braking detected: speed dropped ${decel.toFixed(1)} km/h`,
      });
      await this.insertAlert(conn, vehicleId, deviceId, 'harsh_braking', 'warning',
        `Harsh braking detected: speed dropped ${decel.toFixed(1)} km/h`,
        position, 30, decel);
    }

    // Harsh acceleration (speed increase > 30 km/h between consecutive positions)
    if (prevState && closeInTime && position.speed - Number(prevState.speed) > 30) {
      const accel = position.speed - Number(prevState.speed);
      alerts.push({
        alert_type: 'harsh_acceleration',
        severity: 'warning',
        message: `Harsh acceleration detected: speed increased ${accel.toFixed(1)} km/h`,
      });
      await this.insertAlert(conn, vehicleId, deviceId, 'harsh_acceleration', 'warning',
        `Harsh acceleration detected: speed increased ${accel.toFixed(1)} km/h`,
        position, 30, accel);
    }

    // Idling (speed = 0, ignition on, idle_since exceeds threshold)
    if (position.speed < 2 && alertIgnition && prevState?.idle_since) {
      const idleDuration = (alertTimestamp.getTime() - new Date(prevState.idle_since).getTime()) / 1000;
      if (idleDuration > idleThreshold) {
        alerts.push({
          alert_type: 'idling',
          severity: 'info',
          message: `Vehicle idling for ${Math.round(idleDuration / 60)} minutes`,
        });
        await this.insertAlert(conn, vehicleId, deviceId, 'idling', 'info',
          `Vehicle idling for ${Math.round(idleDuration / 60)} minutes`,
          position, idleThreshold, idleDuration);
      }
    }

    // Low fuel
    if (alertFuelLevel != null && alertFuelLevel < lowFuelPct) {
      alerts.push({
        alert_type: 'low_fuel',
        severity: alertFuelLevel < lowFuelPct / 2 ? 'critical' : 'warning',
        message: `Low fuel level: ${alertFuelLevel.toFixed(1)}%`,
      });
      await this.insertAlert(conn, vehicleId, deviceId, 'low_fuel',
        alertFuelLevel < lowFuelPct / 2 ? 'critical' : 'warning',
        `Low fuel level: ${alertFuelLevel.toFixed(1)}%`,
        position, lowFuelPct, alertFuelLevel);
    }

    // Low battery
    if (alertBatteryLevel != null && alertBatteryLevel < lowBatteryPct) {
      alerts.push({
        alert_type: 'low_battery',
        severity: alertBatteryLevel < lowBatteryPct / 2 ? 'critical' : 'warning',
        message: `Low battery level: ${alertBatteryLevel.toFixed(1)}%`,
      });
      await this.insertAlert(conn, vehicleId, deviceId, 'low_battery',
        alertBatteryLevel < lowBatteryPct / 2 ? 'critical' : 'warning',
        `Low battery level: ${alertBatteryLevel.toFixed(1)}%`,
        position, lowBatteryPct, alertBatteryLevel);
    }

    // SOS (some trackers send alarm=sos in attributes)
    if (alertAttrs.alarm === 'sos' || alertAttrs.sos === true) {
      alerts.push({ alert_type: 'sos', severity: 'critical', message: 'SOS alarm triggered by vehicle' });
      await this.insertAlert(conn, vehicleId, deviceId, 'sos', 'critical',
        'SOS alarm triggered by vehicle', position, null, null);
    }

    return alerts;
  }

  // ────────────────────────────────────────────────────────────────
  // 3. Trip detection
  // ────────────────────────────────────────────────────────────────

  /**
   * Detects trip start/end based on ignition and speed.
   * Returns { tripId, event } where event is 'started', 'ended', or null.
   */
  async detectTrip(
    conn: DataSource,
    vehicleId: string,
    deviceId: string | null,
    position: PositionData,
    prevState: VehicleState | null,
    companyId: string | null,
    branchId: string | null,
  ): Promise<{ tripId: string | null; event: 'started' | 'ended' | null }> {
    const tripAttrs = position.attributes ?? position.raw_attributes ?? {};
    const tripIgnition = position.ignition != null ? Boolean(position.ignition) : Boolean(tripAttrs.ignition ?? false);
    const prevIgnition = prevState?.ignition ?? false;
    const activeTripId = prevState?.trip_id ?? null;
    const tripTimestamp = position.timestamp ?? position.fix_time ?? new Date();

    // ── Trip start: ignition turned on + vehicle starts moving ──
    const tripIgnitionKnown = position.ignition != null || tripAttrs.ignition != null;
    if (!activeTripId && (tripIgnition || !tripIgnitionKnown) && position.speed > 2) {
      const rows = await conn.query(
        `INSERT INTO fleet_trips
           (vehicle_id, device_id, company_id, branch_id, start_time,
            start_lat, start_lon, max_speed, avg_speed, distance_km, idle_seconds, status)
         SELECT $1, $2, COALESCE($3::uuid, v.company_id), COALESCE($4::uuid, v.branch_id), $5, $6, $7, $8, $8, 0, 0, 'active'
           FROM fleet_vehicles v WHERE v.id = $1
         RETURNING id`,
        [vehicleId, deviceId, companyId, branchId, tripTimestamp,
         position.latitude, position.longitude, position.speed],
      );
      const tripId: string = rows[0].id;

      // Link vehicle state to this trip
      await conn.query(
        `UPDATE fleet_vehicle_state SET current_trip_id = $1 WHERE vehicle_id = $2`,
        [tripId, vehicleId],
      );

      this.logger.debug(`Trip ${tripId} started for vehicle ${vehicleId}`);
      return { tripId, event: 'started' };
    }

    // ── Trip continuation: update running stats ──
    if (activeTripId && (tripIgnition || !tripIgnitionKnown || position.speed > 2)) {
      let distanceDelta = 0;
      if (
        prevState?.latitude != null &&
        prevState?.longitude != null &&
        position.speed > 1
      ) {
        distanceDelta = haversineKm(
          Number(prevState.latitude), Number(prevState.longitude),
          position.latitude, position.longitude,
        );
        if (distanceDelta > 10) distanceDelta = 0; // discard GPS glitch
      }

      // Count idle duration within trip
      let idleDelta = 0;
      if (position.speed < 2 && (tripIgnition || !tripIgnitionKnown) && prevState?.idle_since) {
        // The whole interval since last position was idle; approximate
        const prevAt = prevState.last_position_at ? new Date(prevState.last_position_at).getTime() : 0;
        if (prevAt > 0) {
          idleDelta = Math.max(0, Math.round((tripTimestamp.getTime() - prevAt) / 1000));
        }
      }

      await conn.query(
        `UPDATE fleet_trips SET
           distance_km = COALESCE(distance_km, 0) + $1,
           max_speed = GREATEST(COALESCE(max_speed, 0), $2),
           idle_seconds = COALESCE(idle_seconds, 0) + $3,
           end_lat = $4,
           end_lon = $5,
           end_time = $6
         WHERE id = $7`,
        [distanceDelta, position.speed, idleDelta,
         position.latitude, position.longitude, tripTimestamp, activeTripId],
      );

      // Check for trip end by prolonged idle
      if (position.speed < 2 && prevState?.idle_since) {
        const idleSecs = (tripTimestamp.getTime() - new Date(prevState.idle_since).getTime()) / 1000;
        if (idleSecs > DEFAULT_TRIP_END_IDLE_SECONDS) {
          return this.endTrip(conn, vehicleId, activeTripId, position);
        }
      }

      return { tripId: activeTripId, event: null };
    }

    // ── Trip end: ignition off ──
    if (activeTripId && !tripIgnition && prevIgnition) {
      return this.endTrip(conn, vehicleId, activeTripId, position);
    }

    return { tripId: activeTripId, event: null };
  }

  /** Finalise and close a trip. */
  private async endTrip(
    conn: DataSource,
    vehicleId: string,
    tripId: string,
    position: PositionData,
  ): Promise<{ tripId: string | null; event: 'ended' }> {
    const endTime = position.timestamp ?? position.fix_time ?? new Date();
    // Compute avg_speed from distance and duration
    const tripRows = await conn.query(
      `SELECT start_time, distance_km, idle_seconds FROM fleet_trips WHERE id = $1`,
      [tripId],
    );
    if (tripRows.length > 0) {
      const trip = tripRows[0];
      const durationSecs = Math.max(1, (endTime.getTime() - new Date(trip.start_time).getTime()) / 1000);
      const drivingSecs = Math.max(1, durationSecs - Number(trip.idle_seconds || 0));
      const avgSpeed = (Number(trip.distance_km) / drivingSecs) * 3600;

      await conn.query(
        `UPDATE fleet_trips SET
           status = 'completed',
           end_time = $1,
           end_lat = $2,
           end_lon = $3,
           avg_speed = $4,
           duration_seconds = $6
         WHERE id = $5`,
        [endTime, position.latitude, position.longitude, avgSpeed, tripId, Math.round(durationSecs)],
      );
    }

    // Clear trip from vehicle state
    await conn.query(
      `UPDATE fleet_vehicle_state SET current_trip_id = NULL WHERE vehicle_id = $1`,
      [vehicleId],
    );

    this.logger.debug(`Trip ${tripId} ended for vehicle ${vehicleId}`);
    return { tripId: null, event: 'ended' };
  }

  // ────────────────────────────────────────────────────────────────
  // 4. Partition management
  // ────────────────────────────────────────────────────────────────

  /**
   * Creates monthly partitions for fleet_positions for the next 3 months.
   * Safe to call multiple times — skips existing partitions.
   */
  async createPartitions(conn: DataSource): Promise<void> {
    const now = new Date();
    for (let offset = 0; offset <= 3; offset++) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1));
      const nextMonth = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));

      const partName = `fleet_positions_${d.getUTCFullYear()}_${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      const fromStr = d.toISOString().slice(0, 10);
      const toStr = nextMonth.toISOString().slice(0, 10);

      try {
        await conn.query(`
          CREATE TABLE IF NOT EXISTS ${partName} PARTITION OF fleet_positions
          FOR VALUES FROM ('${fromStr}') TO ('${toStr}')
        `);
        this.logger.log(`Partition ${partName} ensured (${fromStr} to ${toStr})`);
      } catch (err: unknown) {
        // 42P07 = relation already exists — fine, 42P00 = parent does not exist — skip silently
        const code = (err as { code?: string }).code;
        if (code === '42P07') {
          this.logger.debug(`Partition ${partName} already exists`);
        } else {
          this.logger.warn(`Could not create partition ${partName}: ${(err as Error).message}`);
        }
      }
    }
  }

  // ────────────────────────────────────────────────────────────────
  // 5. Vehicle state lookup
  // ────────────────────────────────────────────────────────────────

  /** Returns the current vehicle state row or null. */
  async getVehicleState(conn: DataSource, vehicleId: string): Promise<VehicleState | null> {
    const rows = await conn.query(
      `SELECT vehicle_id, device_id, lat AS latitude, lon AS longitude, COALESCE(speed, 0) AS speed, COALESCE(bearing, 0) AS course,
              COALESCE(altitude, 0) AS altitude, COALESCE(ignition, false) AS ignition, fuel_level, battery_level, satellites,
              COALESCE(odometer_km, 0) AS odometer, last_position_at, current_trip_id AS trip_id, idle_since, updated_at
         FROM fleet_vehicle_state WHERE vehicle_id = $1`,
      [vehicleId],
    );
    return rows.length > 0 ? rows[0] as VehicleState : null;
  }

  // ────────────────────────────────────────────────────────────────
  // Helpers
  // ────────────────────────────────────────────────────────────────

  /** Load fleet alert thresholds from fleet_settings (cached per call). */
  private async loadThresholds(
    conn: DataSource,
    _tenantId: string,
  ): Promise<{
    speed_limit_kmh: number | null;
    idle_threshold_seconds: number | null;
    low_fuel_pct: number | null;
    low_battery_pct: number | null;
  }> {
    try {
      const rows = await conn.query(
        `SELECT key, value FROM fleet_settings
         WHERE key IN ('speed_limit_kmh', 'idle_threshold_seconds', 'low_fuel_pct', 'low_battery_pct')
         ORDER BY company_id NULLS FIRST`,
      );
      const map: Record<string, string> = {};
      for (const row of rows) {
        const v = row.value;
        map[row.key] = v === null || v === undefined ? '' : String(typeof v === 'object' && 'value' in v ? v.value : v);
      }
      return {
        speed_limit_kmh: map.speed_limit_kmh ? Number(map.speed_limit_kmh) : null,
        idle_threshold_seconds: map.idle_threshold_seconds ? Number(map.idle_threshold_seconds) : null,
        low_fuel_pct: map.low_fuel_pct ? Number(map.low_fuel_pct) : null,
        low_battery_pct: map.low_battery_pct ? Number(map.low_battery_pct) : null,
      };
    } catch {
      // Table may not exist yet during first migration
      return { speed_limit_kmh: null, idle_threshold_seconds: null, low_fuel_pct: null, low_battery_pct: null };
    }
  }

  /** Insert a single alert row. */
  private async insertAlert(
    conn: DataSource,
    vehicleId: string,
    deviceId: string | null,
    alertType: FleetAlertType,
    severity: AlertSeverity,
    message: string,
    position: PositionData,
    thresholdValue: number | null,
    actualValue: number | null,
    geofenceId: string | null = null,
  ): Promise<void> {
    const ts = position.timestamp ?? position.fix_time ?? new Date();
    await conn.query(
      `INSERT INTO fleet_alerts (vehicle_id, alert_type, severity, message, data, company_id, branch_id, created_at)
       SELECT $1::uuid, $2::varchar, $3::fleet_alert_severity, $4, $5::jsonb, v.company_id, v.branch_id, $6::timestamptz FROM fleet_vehicles v
        WHERE v.id = $1::uuid
          -- one open alert of a kind per vehicle per 10 minutes, so a long speeding stretch is one alert
          AND NOT EXISTS (SELECT 1 FROM fleet_alerts a WHERE a.vehicle_id = $1::uuid AND a.alert_type = $2::varchar
                            AND a.acknowledged_at IS NULL AND a.created_at > $6::timestamptz - INTERVAL '10 minutes')`,
      [
        vehicleId,
        alertType,
        severity === 'warning' ? 'medium' : severity,
        message,
        JSON.stringify({ device_id: deviceId, lat: position.latitude, lon: position.longitude, speed: position.speed,
          threshold: thresholdValue, actual: actualValue, geofence_id: geofenceId }),
        ts,
      ],
    );
  }
}
