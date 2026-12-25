import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';

/** A point on the Earth's surface. */
export interface LatLon {
  lat: number;
  lon: number;
}

/** Circle geofence coordinates stored in JSONB. */
export interface CircleCoordinates {
  center: LatLon;
  radius: number; // meters
}

/** Time window stored in JSONB on fleet_geofences. */
export interface TimeWindow {
  days: number[]; // 0=Sunday .. 6=Saturday
  start: string;  // "HH:mm"
  end: string;    // "HH:mm"
}

/** A geofence row from the database. */
export interface GeofenceRow {
  id: string;
  name: string;
  geofence_type: 'circle' | 'polygon';
  coordinates: LatLon[] | CircleCoordinates;
  speed_limit: number | null;
  time_window: TimeWindow | null;
  alert_on_enter: boolean;
  alert_on_exit: boolean;
  alert_on_speeding: boolean;
}

/** Result of a single geofence check against a position. */
export interface GeofenceCheckResult {
  geofenceId: string;
  geofenceName: string;
  inside: boolean;
  distance?: number; // meters, for circle geofences
}

/** An event produced by comparing current position with previous geofence state. */
export interface GeofenceEvent {
  geofenceId: string;
  geofenceName: string;
  eventType: 'enter' | 'exit' | 'speeding';
}

const EARTH_RADIUS_METERS = 6_371_000;

/** Convert degrees to radians. */
function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Haversine distance between two points on Earth.
 * @returns distance in meters
 */
export function haversineDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_METERS * c;
}

/**
 * Ray-casting algorithm: is the point (lat, lon) inside the polygon?
 * The polygon is an array of vertices; the last edge connects the last vertex back to the first.
 */
export function pointInPolygon(
  lat: number,
  lon: number,
  polygon: LatLon[],
): boolean {
  if (!polygon || polygon.length < 3) return false;

  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].lat;
    const yi = polygon[i].lon;
    const xj = polygon[j].lat;
    const yj = polygon[j].lon;

    const intersect =
      yi > lon !== yj > lon &&
      lat < ((xj - xi) * (lon - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Is the point inside a circle defined by center + radius?
 */
export function pointInCircle(
  lat: number,
  lon: number,
  centerLat: number,
  centerLon: number,
  radiusMeters: number,
): boolean {
  return haversineDistance(lat, lon, centerLat, centerLon) <= radiusMeters;
}

/**
 * Is the current moment inside the geofence's configured time window?
 * Returns true when no time window is set (always active).
 */
export function isInTimeWindow(
  timeWindow: TimeWindow | null | undefined,
  now: Date,
): boolean {
  if (!timeWindow) return true;

  const { days, start, end } = timeWindow;

  // Check day of week
  if (days && days.length > 0 && !days.includes(now.getUTCDay())) {
    return false;
  }

  // Check time range (UTC)
  if (start && end) {
    const [startH, startM] = start.split(':').map(Number);
    const [endH, endM] = end.split(':').map(Number);
    const startMinutes = startH * 60 + startM;
    const endMinutes = endH * 60 + endM;
    const nowMinutes = now.getUTCHours() * 60 + now.getUTCMinutes();

    // Handle overnight windows (e.g. 22:00 - 06:00)
    if (startMinutes <= endMinutes) {
      if (nowMinutes < startMinutes || nowMinutes > endMinutes) return false;
    } else {
      if (nowMinutes < startMinutes && nowMinutes > endMinutes) return false;
    }
  }

  return true;
}

/** Circle centre from the stored geometry: {center: {lat, lon}}, {center: [lat, lon]}, {lat, lon/lng} or GeoJSON Point. */
export function circleCenter(g: unknown): LatLon {
  const o = (g ?? {}) as Record<string, unknown>;
  const c = (o.center ?? o) as unknown;
  if (Array.isArray(c)) return { lat: Number(c[0]), lon: Number(c[1]) };
  const cc = (c ?? {}) as Record<string, unknown>;
  if (o.type === 'Point' && Array.isArray(o.coordinates)) return { lat: Number(o.coordinates[1]), lon: Number(o.coordinates[0]) };
  return { lat: Number(cc.lat ?? cc.latitude), lon: Number(cc.lon ?? cc.lng ?? cc.longitude) };
}

/** Polygon points from the stored geometry: [{lat, lon}], [[lat, lon]], {points: [...]} or a GeoJSON Polygon ([lon, lat]). */
export function polygonPoints(g: unknown): LatLon[] {
  const o = g as Record<string, unknown> | unknown[] | null;
  if (o && !Array.isArray(o) && o.type === 'Polygon' && Array.isArray(o.coordinates)) {
    return ((o.coordinates as unknown[][])[0] ?? []).map((p) => ({ lat: Number((p as number[])[1]), lon: Number((p as number[])[0]) }));
  }
  const list = Array.isArray(o) ? o : ((o?.points ?? o?.coordinates ?? []) as unknown[]);
  return list.map((p) => Array.isArray(p)
    ? { lat: Number(p[0]), lon: Number(p[1]) }
    : { lat: Number((p as Record<string, unknown>).lat), lon: Number((p as Record<string, unknown>).lon ?? (p as Record<string, unknown>).lng) });
}

@Injectable()
export class FleetGeofenceService {
  private readonly logger = new Logger(FleetGeofenceService.name);

  /**
   * Check whether the position is inside a single geofence.
   */
  checkSingleGeofence(
    lat: number,
    lon: number,
    geofence: GeofenceRow,
  ): GeofenceCheckResult {
    const base = {
      geofenceId: geofence.id,
      geofenceName: geofence.name,
    };

    if (geofence.geofence_type === 'circle') {
      const coords = geofence.coordinates as CircleCoordinates;
      if (!coords?.center) {
        return { ...base, inside: false };
      }
      const dist = haversineDistance(
        lat,
        lon,
        coords.center.lat,
        coords.center.lon,
      );
      return { ...base, inside: dist <= coords.radius, distance: dist };
    }

    // polygon
    const polygon = geofence.coordinates as LatLon[];
    return { ...base, inside: pointInPolygon(lat, lon, polygon) };
  }

  /**
   * Load all active geofences that apply to a vehicle.
   * A geofence applies if:
   *  - it is linked to the vehicle in fleet_geofence_vehicles, OR
   *  - it has no specific vehicle assignments (applies to all vehicles in the company/branch scope).
   */
  async loadApplicableGeofences(
    conn: DataSource,
    vehicleId: string,
    companyId: string | null,
    branchId: string | null,
  ): Promise<GeofenceRow[]> {
    const params: unknown[] = [vehicleId];
    let companyClause = '';
    if (companyId) {
      params.push(companyId);
      companyClause = ` AND (g.company_id IS NULL OR g.company_id = $${params.length})`;
    }
    if (branchId) {
      params.push(branchId);
      companyClause += ` AND (g.branch_id IS NULL OR g.branch_id = $${params.length})`;
    }

    // A geofence with no assigned vehicles or groups covers every vehicle.
    const rows = await conn.query(
      `SELECT g.id, g.name, g.type::text AS geofence_type, g.geometry, g.radius_meters, g.speed_limit, g.time_window
       FROM fleet_geofences g
       LEFT JOIN fleet_vehicles v ON v.id = $1
       WHERE g.is_active = true
         ${companyClause}
         AND (
           (COALESCE(cardinality(g.assigned_vehicles), 0) = 0 AND COALESCE(cardinality(g.assigned_groups), 0) = 0)
           OR $1 = ANY(g.assigned_vehicles)
           OR v.group_id = ANY(g.assigned_groups)
         )`,
      params,
    );

    return (rows ?? []).map((r: Record<string, unknown>) => {
      const type = r.geofence_type === 'polygon' ? 'polygon' : 'circle';
      const geometry = typeof r.geometry === 'string' ? JSON.parse(r.geometry as string) : r.geometry;
      const speedLimit = r.speed_limit != null ? Number(r.speed_limit) : null;
      return {
        id: r.id as string,
        name: r.name as string,
        geofence_type: type,
        coordinates: type === 'circle'
          ? { center: circleCenter(geometry), radius: Number(r.radius_meters ?? (geometry as { radius?: number })?.radius ?? 0) }
          : polygonPoints(geometry),
        speed_limit: speedLimit,
        time_window:
          typeof r.time_window === 'string'
            ? JSON.parse(r.time_window as string)
            : (r.time_window as TimeWindow | null),
        alert_on_enter: true,
        alert_on_exit: true,
        alert_on_speeding: speedLimit != null,
      } as GeofenceRow;
    });
  }

  /**
   * Check all applicable geofences for a vehicle at a given position.
   * Returns the check results for each geofence (inside or not).
   */
  async checkGeofences(
    conn: DataSource,
    vehicleId: string,
    lat: number,
    lon: number,
    companyId: string | null,
    branchId: string | null,
  ): Promise<GeofenceCheckResult[]> {
    const geofences = await this.loadApplicableGeofences(
      conn,
      vehicleId,
      companyId,
      branchId,
    );
    const now = new Date();
    const results: GeofenceCheckResult[] = [];

    for (const gf of geofences) {
      if (!isInTimeWindow(gf.time_window, now)) {
        // Outside the geofence's active time window -- treat as not inside
        results.push({
          geofenceId: gf.id,
          geofenceName: gf.name,
          inside: false,
        });
        continue;
      }
      results.push(this.checkSingleGeofence(lat, lon, gf));
    }

    return results;
  }

  /**
   * Full geofence processing pipeline:
   * 1. Load applicable geofences for the vehicle
   * 2. Check current position against each
   * 3. Compare with previous geofence state from fleet_vehicle_state
   * 4. Detect enter/exit transitions
   * 5. Insert fleet_geofence_events
   * 6. Insert fleet_alerts for violations
   * 7. Update fleet_vehicle_state.current_geofences
   *
   * @returns Array of events that were generated
   */
  async processGeofenceCheck(
    conn: DataSource,
    vehicleId: string,
    lat: number,
    lon: number,
    speed: number,
    companyId: string | null,
    branchId: string | null,
    tenantId: string,
    deviceId?: string,
  ): Promise<GeofenceEvent[]> {
    // 1. Load geofences and check position
    const geofences = await this.loadApplicableGeofences(
      conn,
      vehicleId,
      companyId,
      branchId,
    );

    if (geofences.length === 0) return [];

    const now = new Date();
    const events: GeofenceEvent[] = [];

    // 2. Build a map of geofence id -> inside (boolean) + geofence row
    const currentState: Record<string, boolean> = {};
    const geofenceMap: Record<string, GeofenceRow> = {};

    for (const gf of geofences) {
      geofenceMap[gf.id] = gf;
      if (!isInTimeWindow(gf.time_window, now)) {
        currentState[gf.id] = false;
        continue;
      }
      const result = this.checkSingleGeofence(lat, lon, gf);
      currentState[gf.id] = result.inside;
    }

    // 3. Load previous geofence state from fleet_vehicle_state
    const stateRows = await conn.query(
      `SELECT current_geofences FROM fleet_vehicle_state WHERE vehicle_id = $1`,
      [vehicleId],
    );
    const prevGeofences: string[] =
      stateRows && stateRows.length > 0 && stateRows[0].current_geofences
        ? (typeof stateRows[0].current_geofences === 'string'
            ? JSON.parse(stateRows[0].current_geofences)
            : stateRows[0].current_geofences)
        : [];

    const prevSet = new Set(prevGeofences);
    const currentInsideIds: string[] = [];

    // 4. Detect transitions
    for (const gfId of Object.keys(currentState)) {
      const isInside = currentState[gfId];
      const wasInside = prevSet.has(gfId);
      const gf = geofenceMap[gfId];

      if (isInside) {
        currentInsideIds.push(gfId);
      }

      // Enter: now inside, was not before
      if (isInside && !wasInside) {
        if (gf.alert_on_enter) {
          events.push({
            geofenceId: gfId,
            geofenceName: gf.name,
            eventType: 'enter',
          });

          await this.insertGeofenceEvent(
            conn,
            vehicleId,
            deviceId ?? null,
            gfId,
            'enter',
            lat,
            lon,
            speed,
          );

          await this.insertAlert(
            conn,
            tenantId,
            vehicleId,
            deviceId ?? null,
            companyId,
            branchId,
            'geofence_enter',
            `Vehicle entered geofence "${gf.name}"`,
            lat,
            lon,
            speed,
            { geofence_id: gfId, geofence_name: gf.name },
          );
        }
      }

      // Exit: was inside, now not
      if (!isInside && wasInside) {
        if (gf.alert_on_exit) {
          events.push({
            geofenceId: gfId,
            geofenceName: gf.name,
            eventType: 'exit',
          });

          await this.insertGeofenceEvent(
            conn,
            vehicleId,
            deviceId ?? null,
            gfId,
            'exit',
            lat,
            lon,
            speed,
          );

          await this.insertAlert(
            conn,
            tenantId,
            vehicleId,
            deviceId ?? null,
            companyId,
            branchId,
            'geofence_exit',
            `Vehicle exited geofence "${gf.name}"`,
            lat,
            lon,
            speed,
            { geofence_id: gfId, geofence_name: gf.name },
          );
        }
      }

      // Speeding inside geofence
      if (isInside && gf.alert_on_speeding && gf.speed_limit != null && speed > gf.speed_limit) {
        events.push({
          geofenceId: gfId,
          geofenceName: gf.name,
          eventType: 'speeding',
        });

        await this.insertGeofenceEvent(
          conn,
          vehicleId,
          deviceId ?? null,
          gfId,
          'speeding',
          lat,
          lon,
          speed,
        );

        await this.insertAlert(
          conn,
          tenantId,
          vehicleId,
          deviceId ?? null,
          companyId,
          branchId,
          'geofence_speeding',
          `Vehicle speeding in geofence "${gf.name}": ${speed.toFixed(1)} km/h (limit: ${gf.speed_limit} km/h)`,
          lat,
          lon,
          speed,
          {
            geofence_id: gfId,
            geofence_name: gf.name,
            speed_limit: gf.speed_limit,
          },
        );
      }
    }

    // 5. Update fleet_vehicle_state with current geofence list
    await conn.query(
      `UPDATE fleet_vehicle_state
       SET current_geofences = $2,
           updated_at = NOW()
       WHERE vehicle_id = $1`,
      [vehicleId, JSON.stringify(currentInsideIds)],
    );

    return events;
  }

  /** Insert a row into fleet_geofence_events. */
  private async insertGeofenceEvent(
    conn: DataSource,
    vehicleId: string,
    deviceId: string | null,
    geofenceId: string,
    eventType: string,
    lat: number,
    lon: number,
    speed: number,
  ): Promise<void> {
    try {
      await conn.query(
        `INSERT INTO fleet_geofence_events (vehicle_id, geofence_id, event_type, lat, lon, speed, company_id, branch_id)
         SELECT $1, $2, $3::fleet_geofence_event_type, $4, $5, $6, v.company_id, v.branch_id FROM fleet_vehicles v WHERE v.id = $1`,
        [vehicleId, geofenceId, eventType, lat, lon, speed],
      );
    } catch (err: unknown) {
      this.logger.error(
        `Failed to insert geofence event: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  /** Insert a fleet_alerts row. */
  private async insertAlert(
    conn: DataSource,
    tenantId: string,
    vehicleId: string,
    deviceId: string | null,
    companyId: string | null,
    branchId: string | null,
    alertType: string,
    message: string,
    lat: number,
    lon: number,
    speed: number,
    metadata: Record<string, unknown>,
  ): Promise<void> {
    try {
      await conn.query(
        `INSERT INTO fleet_alerts (vehicle_id, alert_type, severity, message, data, company_id, branch_id)
         SELECT $1::uuid, $2::varchar, 'medium', $3, $4::jsonb, COALESCE($5::uuid, v.company_id), COALESCE($6::uuid, v.branch_id)
           FROM fleet_vehicles v WHERE v.id = $1::uuid
            AND NOT EXISTS (SELECT 1 FROM fleet_alerts a WHERE a.vehicle_id = $1::uuid AND a.alert_type = $2::varchar
                              AND a.acknowledged_at IS NULL AND a.created_at > now() - INTERVAL '10 minutes'
                              AND a.data->>'geofence_id' IS NOT DISTINCT FROM ($4::jsonb)->>'geofence_id')`,
        [
          vehicleId,
          alertType,
          message,
          JSON.stringify({ ...metadata, device_id: deviceId, lat, lon, speed, tenant_id: tenantId }),
          companyId,
          branchId,
        ],
      );
    } catch (err: unknown) {
      this.logger.error(
        `Failed to insert fleet alert: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}
