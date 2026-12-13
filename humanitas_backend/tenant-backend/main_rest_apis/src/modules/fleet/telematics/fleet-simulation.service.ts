import { Injectable, Logger, Inject, forwardRef, OnModuleDestroy } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { FleetPositionsService } from './fleet-positions.service';
import { FleetGateway } from './fleet.gateway';

/**
 * Addis Ababa waypoints for realistic city driving simulation.
 */
const WAYPOINTS: ReadonlyArray<{ name: string; lat: number; lon: number }> = [
  { name: 'Bole Airport',          lat: 9.0222, lon: 38.7986 },
  { name: 'Meskel Square',         lat: 9.0105, lon: 38.7627 },
  { name: 'Merkato',               lat: 9.0373, lon: 38.7418 },
  { name: 'Piazza',                lat: 9.0232, lon: 38.7490 },
  { name: 'CMC',                   lat: 9.0407, lon: 38.8290 },
  { name: 'Mexico Square',         lat: 9.0122, lon: 38.7420 },
  { name: 'National Palace',       lat: 9.0167, lon: 38.7558 },
  { name: 'St. George Cathedral',  lat: 9.0200, lon: 38.7483 },
];

/** Simulation tick interval in milliseconds. */
const TICK_MS = 5_000;

/** Probability of stopping at a "red light" each tick (when moving). */
const RED_LIGHT_PROBABILITY = 0.08;

/** Probability of a harsh braking event each tick (when moving above 30 km/h). */
const HARSH_BRAKE_PROBABILITY = 0.03;

/** km/h → m/s */
const KMH_TO_MS = 1 / 3.6;

/** Earth radius in metres. */
const EARTH_R = 6_371_000;

interface SimVehicleState {
  vehicleId: string;
  deviceId: string;
  companyId: string | null;
  branchId: string | null;
  lat: number;
  lon: number;
  speed: number;        // km/h
  course: number;       // degrees 0-360
  targetWaypointIndex: number;
  fuelLevel: number;    // 0-100
  batteryLevel: number; // 0-100
  ignition: boolean;
  idleUntil: number | null; // Date.now() when idle period ends
  tripActive: boolean;
  prevSpeed: number;    // for harsh-brake detection
}

interface SimSession {
  interval: ReturnType<typeof setInterval>;
  vehicles: SimVehicleState[];
}

@Injectable()
export class FleetSimulationService implements OnModuleDestroy {
  private readonly logger = new Logger(FleetSimulationService.name);
  private readonly sessions = new Map<string, SimSession>();

  constructor(
    private readonly databaseService: DatabaseService,
    @Inject(forwardRef(() => FleetPositionsService))
    private readonly positionsService: FleetPositionsService,
    @Inject(forwardRef(() => FleetGateway))
    private readonly fleetGateway: FleetGateway,
  ) {}

  onModuleDestroy(): void {
    for (const [tenantId] of this.sessions) {
      this.stop(tenantId);
    }
  }

  isRunning(tenantId: string): boolean {
    return this.sessions.has(tenantId);
  }

  /**
   * Start the simulation for a tenant. Loads all active vehicles with bound GPS
   * devices and begins generating positions every 5 seconds.
   */
  async start(tenantId: string): Promise<{ vehicleCount: number }> {
    if (this.sessions.has(tenantId)) {
      this.stop(tenantId);
    }

    const conn = await this.databaseService.getTenantConnectionById(tenantId);

    // Load vehicles that have an authorized, bound GPS device
    const rows: Array<{
      vehicle_id: string;
      device_id: string;
      company_id: string | null;
      branch_id: string | null;
    }> = await conn.query(`
      SELECT v.id AS vehicle_id, d.id AS device_id,
             v.company_id, v.branch_id
      FROM fleet_vehicles v
      JOIN fleet_gps_devices d ON d.vehicle_id = v.id AND d.status = 'authorized'
      WHERE v.status = 'active'
      LIMIT 200
    `);

    if (rows.length === 0) {
      this.logger.warn(`Simulation start: no active vehicles with bound devices for tenant ${tenantId}`);
      return { vehicleCount: 0 };
    }

    const vehicles: SimVehicleState[] = rows.map((r) => {
      const startWp = Math.floor(Math.random() * WAYPOINTS.length);
      return {
        vehicleId: r.vehicle_id,
        deviceId: r.device_id,
        companyId: r.company_id,
        branchId: r.branch_id,
        lat: WAYPOINTS[startWp].lat + jitter(),
        lon: WAYPOINTS[startWp].lon + jitter(),
        speed: 0,
        course: Math.random() * 360,
        targetWaypointIndex: (startWp + 1) % WAYPOINTS.length,
        fuelLevel: 60 + Math.random() * 35,  // 60-95%
        batteryLevel: 90 + Math.random() * 10, // 90-100%
        ignition: true,
        idleUntil: null,
        tripActive: false,
        prevSpeed: 0,
      };
    });

    const interval = setInterval(() => {
      this.tick(tenantId).catch((err) => {
        this.logger.error(`Simulation tick error for tenant ${tenantId}: ${err.message}`);
      });
    }, TICK_MS);

    this.sessions.set(tenantId, { interval, vehicles });
    this.logger.log(`Simulation started for tenant ${tenantId} with ${vehicles.length} vehicle(s)`);
    return { vehicleCount: vehicles.length };
  }

  /** Stop the simulation for a tenant. */
  stop(tenantId: string): void {
    const session = this.sessions.get(tenantId);
    if (session) {
      clearInterval(session.interval);
      this.sessions.delete(tenantId);
      this.logger.log(`Simulation stopped for tenant ${tenantId}`);
    }
  }

  // ── Core tick ──────────────────────────────────────────────────────────

  private async tick(tenantId: string): Promise<void> {
    const session = this.sessions.get(tenantId);
    if (!session) return;

    const conn = await this.databaseService.getTenantConnectionById(tenantId);
    const now = Date.now();

    for (const v of session.vehicles) {
      this.advanceVehicle(v, now);

      const position: import('./fleet-positions.service').PositionData = {
        latitude: v.lat,
        longitude: v.lon,
        speed: v.speed,
        course: v.course,
        altitude: 2300 + Math.random() * 100, // Addis Ababa altitude ~2400m
        timestamp: new Date(),
        attributes: {
          ignition: v.ignition,
          fuel_level: round2(v.fuelLevel),
          battery_level: round2(v.batteryLevel),
          satellites: 8 + Math.floor(Math.random() * 7),
          hdop: round2(0.6 + Math.random() * 1.4),
          simulated: true,
        },
      };

      try {
        await this.positionsService.storePosition(conn, v.deviceId, v.vehicleId, position, tenantId);
      } catch (err: unknown) {
        this.logger.warn(`Simulation: failed to store position for vehicle ${v.vehicleId}: ${(err as Error).message}`);
      }
    }
  }

  // ── Vehicle state machine ─────────────────────────────────────────────

  private advanceVehicle(v: SimVehicleState, now: number): void {
    v.prevSpeed = v.speed;

    // If idling (red light / pause), wait until the idle period ends
    if (v.idleUntil !== null) {
      if (now < v.idleUntil) {
        v.speed = 0;
        return;
      }
      // Idle period over: resume
      v.idleUntil = null;
      v.ignition = true;
      v.tripActive = true;
    }

    const target = WAYPOINTS[v.targetWaypointIndex];
    const distToTarget = haversineMetres(v.lat, v.lon, target.lat, target.lon);

    // Arrived at waypoint: pick next one, possibly stop
    if (distToTarget < 80) {
      v.targetWaypointIndex = (v.targetWaypointIndex + 1 + Math.floor(Math.random() * (WAYPOINTS.length - 1))) % WAYPOINTS.length;

      // 30% chance of a longer stop at a waypoint (simulating a delivery/pickup)
      if (Math.random() < 0.30) {
        const stopDuration = 60_000 + Math.random() * 180_000; // 1-4 min
        v.idleUntil = now + stopDuration;
        v.speed = 0;
        v.ignition = false;
        v.tripActive = false;
        return;
      }
    }

    // Random red light stop
    if (v.speed > 5 && Math.random() < RED_LIGHT_PROBABILITY) {
      const idleSec = 30 + Math.random() * 90; // 30-120s
      v.idleUntil = now + idleSec * 1000;
      v.speed = 0;
      // Ignition stays on at a red light
      return;
    }

    // Harsh braking event
    if (v.speed > 30 && Math.random() < HARSH_BRAKE_PROBABILITY) {
      v.speed = Math.max(0, v.speed - 25 - Math.random() * 15); // lose 25-40 km/h
      return;
    }

    // Accelerate / cruise toward target speed
    const desiredSpeed = 20 + Math.random() * 40; // 20-60 km/h
    if (v.speed < desiredSpeed) {
      v.speed = Math.min(v.speed + 3 + Math.random() * 5, desiredSpeed);
    } else {
      v.speed = Math.max(v.speed - 2 - Math.random() * 3, desiredSpeed * 0.7);
    }

    // Bearing toward target
    v.course = bearing(v.lat, v.lon, target.lat, target.lon);
    // Add slight noise for realism
    v.course = (v.course + (Math.random() - 0.5) * 10 + 360) % 360;

    // Move the vehicle forward for one tick duration
    const distanceM = v.speed * KMH_TO_MS * (TICK_MS / 1000);
    const moved = moveLatLon(v.lat, v.lon, v.course, distanceM);
    v.lat = moved.lat;
    v.lon = moved.lon;

    v.ignition = true;
    v.tripActive = true;

    // Fuel decreases slowly
    v.fuelLevel = Math.max(5, v.fuelLevel - 0.005 - Math.random() * 0.005);

    // Battery fluctuates slightly
    v.batteryLevel = clamp(v.batteryLevel + (Math.random() - 0.5) * 0.2, 70, 100);
  }
}

// ── Geo math helpers ──────────────────────────────────────────────────────

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

/** Haversine distance in metres between two lat/lon points. */
function haversineMetres(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return EARTH_R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Initial bearing from point 1 to point 2 in degrees (0-360). */
function bearing(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLon = toRad(lon2 - lon1);
  const y = Math.sin(dLon) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLon);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/** Move a lat/lon point by `distance` metres on the given bearing. */
function moveLatLon(
  lat: number,
  lon: number,
  bearingDeg: number,
  distanceM: number,
): { lat: number; lon: number } {
  const angular = distanceM / EARTH_R;
  const br = toRad(bearingDeg);
  const lat1 = toRad(lat);
  const lon1 = toRad(lon);

  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(angular) + Math.cos(lat1) * Math.sin(angular) * Math.cos(br),
  );
  const lon2 =
    lon1 +
    Math.atan2(
      Math.sin(br) * Math.sin(angular) * Math.cos(lat1),
      Math.cos(angular) - Math.sin(lat1) * Math.sin(lat2),
    );

  return { lat: toDeg(lat2), lon: toDeg(lon2) };
}

/** Small random jitter in degrees (~50-100 m). */
function jitter(): number {
  return (Math.random() - 0.5) * 0.001;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
