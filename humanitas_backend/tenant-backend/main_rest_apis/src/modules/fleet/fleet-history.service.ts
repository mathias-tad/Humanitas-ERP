import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type { CatalogContext } from '../../common/records/record-context';
import { companyFilter, isVisible, resolveCompanyScope, type CompanyScope, type Queryable } from '../../common/records/record-scope';
import {
  DEFAULT_MIN_STOP_MINUTES,
  DEFAULT_ROUTE_POINTS,
  SILENT_GAP_MINUTES,
  durationText,
  historyRange,
  mergeTimeline,
  per100km,
  routeDistanceKm,
  routeStep,
  summarizeStops,
  type HistoryRange,
  type RoutePoint,
  type Stop,
  type TimelineItem,
} from './fleet-history.rules';

type Row = Record<string, unknown>;
const num = (v: unknown) => (v === null || v === undefined || v === '' ? 0 : Number(v));
const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : v ? new Date(String(v)).toISOString() : null);

/** The longest range of the fleet-wide report (every vehicle's positions are read for stops). */
const FLEET_REPORT_MAX_DAYS = 93;

/**
 * Vehicle history (featureslist §36): route on the map, trips, stops and parking, fuel, charging,
 * alerts, geofence events, services, costs and incidents for any range (today, week, month or
 * picked dates), per vehicle and as a fleet report. Read-only; scope like every fleet query.
 */
@Injectable()
export class FleetHistoryService {
  constructor(private readonly databaseService: DatabaseService) {}

  private async open(ctx: CatalogContext) {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  private async vehicle(conn: Queryable, scope: CompanyScope, id: string): Promise<Row> {
    const [v] = await conn.query(
      `SELECT v.id, v.plate, v.make, v.model, v.powertrain::text AS powertrain, v.company_id, v.branch_id,
              v.tank_capacity_litres, v.battery_capacity_kwh
         FROM fleet_vehicles v WHERE v.id = $1`,
      [id],
    );
    if (!v || !isVisible(scope, v.company_id as string, v.branch_id as string)) throw new NotFoundException('Vehicle not found');
    return v;
  }

  /** A time zone Postgres knows (per-day totals), else UTC. */
  private async zone(conn: Queryable, tz: string): Promise<string> {
    if (tz === 'UTC') return tz;
    try {
      await conn.query(`SELECT now() AT TIME ZONE $1`, [tz]);
      return tz;
    } catch {
      return 'UTC';
    }
  }

  private range(q: { from?: string; to?: string; tz?: string }): HistoryRange {
    return historyRange(q);
  }

  // ── Route ────────────────────────────────────────────────────────────────────

  private async routePoints(conn: Queryable, vehicleId: string, from: Date, to: Date, maxPoints: number) {
    const [{ n }] = await conn.query(
      `SELECT count(*)::int AS n FROM fleet_positions WHERE vehicle_id = $1 AND fix_time >= $2 AND fix_time < $3`,
      [vehicleId, from, to],
    );
    const step = routeStep(num(n), maxPoints);
    const rows: Row[] = await conn.query(
      `SELECT fix_time, lat::float8 AS lat, lon::float8 AS lon, COALESCE(speed, 0)::float8 AS speed, bearing::float8 AS bearing, ignition
         FROM (SELECT p.*, row_number() OVER (ORDER BY fix_time) AS rn
                 FROM fleet_positions p WHERE p.vehicle_id = $1 AND p.fix_time >= $2 AND p.fix_time < $3) x
        WHERE (rn - 1) % $4 = 0 OR rn = $5
        ORDER BY fix_time`,
      [vehicleId, from, to, step, num(n)],
    );
    const points: RoutePoint[] = rows.map((r) => ({
      t: iso(r.fix_time) as string,
      lat: num(r.lat),
      lon: num(r.lon),
      speed: Math.round(num(r.speed) * 10) / 10,
      bearing: r.bearing === null || r.bearing === undefined ? null : num(r.bearing),
      ignition: r.ignition === null || r.ignition === undefined ? null : Boolean(r.ignition),
    }));
    return { points, total_points: num(n), step };
  }

  private bounds(points: RoutePoint[]) {
    if (!points.length) return null;
    let s = 90, w = 180, n = -90, e = -180;
    for (const p of points) {
      s = Math.min(s, p.lat); n = Math.max(n, p.lat); w = Math.min(w, p.lon); e = Math.max(e, p.lon);
    }
    return { south: s, west: w, north: n, east: e };
  }

  /** The way the vehicle went in the range (thinned to max_points), with its stops. */
  async vehicleRoute(ctx: CatalogContext, vehicleId: string, q: { from?: string; to?: string; max_points?: number; min_minutes?: number }) {
    const { conn, scope } = await this.open(ctx);
    const v = await this.vehicle(conn, scope, vehicleId);
    const r = this.range(q);
    const { points, total_points, step } = await this.routePoints(conn, vehicleId, r.from, r.to, q.max_points ?? DEFAULT_ROUTE_POINTS);
    const stops = await this.stopsFor(conn, vehicleId, r, q.min_minutes);
    return {
      vehicle: { id: v.id, plate: v.plate, make: v.make, model: v.model, powertrain: v.powertrain },
      from: r.from.toISOString(),
      to: r.to.toISOString(),
      total_points,
      returned_points: points.length,
      thinned: step > 1,
      distance_km: routeDistanceKm(points),
      max_speed: points.reduce((m, p) => Math.max(m, p.speed), 0),
      bounds: this.bounds(points),
      points,
      stops,
    };
  }

  /** The way one trip went. */
  async tripRoute(ctx: CatalogContext, tripId: string, q: { max_points?: number }) {
    const { conn, scope } = await this.open(ctx);
    const [t] = await conn.query(`SELECT * FROM fleet_trips WHERE id = $1`, [tripId]);
    if (!t || !isVisible(scope, t.company_id as string, t.branch_id as string)) throw new NotFoundException('Trip not found');
    const from = new Date(String(t.start_time));
    const to = t.end_time ? new Date(new Date(String(t.end_time)).getTime() + 1000) : new Date();
    const { points, total_points, step } = await this.routePoints(conn, String(t.vehicle_id), from, to, q.max_points ?? DEFAULT_ROUTE_POINTS);
    return {
      trip: t,
      total_points,
      returned_points: points.length,
      thinned: step > 1,
      distance_km: routeDistanceKm(points),
      bounds: this.bounds(points),
      points,
    };
  }

  // ── Stops and parking ────────────────────────────────────────────────────────

  private async stopsFor(conn: Queryable, vehicleId: string, r: HistoryRange, minMinutes?: number): Promise<Stop[]> {
    const rows: Row[] = await conn.query(
      `WITH p AS (
         SELECT fix_time, lat::float8 AS lat, lon::float8 AS lon, COALESCE(speed, 0)::float8 AS speed, ignition,
                lead(fix_time) OVER w AS next_time, lead(lat::float8) OVER w AS next_lat, lead(lon::float8) OVER w AS next_lon
           FROM fleet_positions WHERE vehicle_id = $1 AND fix_time >= $2 AND fix_time < $3
         WINDOW w AS (ORDER BY fix_time)
       ), q AS (
         -- standing still: under 2 km/h, or no message for a while at the same place (tracker asleep)
         SELECT *, (speed < 2 OR (next_time - fix_time > make_interval(mins => $4)
                    AND abs(next_lat - lat) < 0.003 AND abs(next_lon - lon) < 0.003)) AS still
           FROM p
       ), g AS (
         SELECT *, sum(CASE WHEN still THEN 0 ELSE 1 END) OVER (ORDER BY fix_time) AS grp FROM q
       )
       SELECT min(fix_time) AS start_time, max(COALESCE(next_time, fix_time)) AS end_time,
              bool_or(next_time IS NULL) AS ongoing, avg(lat) AS lat, avg(lon) AS lon,
              bool_or(ignition IS TRUE) AS ign_on, bool_or(ignition IS NOT NULL) AS ign_known
         FROM g WHERE still GROUP BY grp ORDER BY min(fix_time)`,
      [vehicleId, r.from, r.to, SILENT_GAP_MINUTES],
    );
    const min = Math.max(0, minMinutes ?? DEFAULT_MIN_STOP_MINUTES) * 60;
    const rangeEnd = Math.min(Date.now(), r.to.getTime());
    const stops: Stop[] = [];
    for (const row of rows) {
      const start = new Date(String(row.start_time)).getTime();
      const ongoing = Boolean(row.ongoing);
      const end = ongoing ? Math.max(rangeEnd, start) : new Date(String(row.end_time)).getTime();
      const duration = Math.round((end - start) / 1000);
      if (duration < min) continue;
      stops.push({
        start_time: new Date(start).toISOString(),
        end_time: new Date(end).toISOString(),
        duration_seconds: duration,
        lat: num(row.lat),
        lon: num(row.lon),
        kind: row.ign_known && row.ign_on ? 'idle' : 'parking',
        ongoing,
      });
    }
    return stops;
  }

  /** Every stop in the range: parking (ignition off or unknown) and idling (engine on), with totals. */
  async vehicleStops(ctx: CatalogContext, vehicleId: string, q: { from?: string; to?: string; min_minutes?: number }) {
    const { conn, scope } = await this.open(ctx);
    await this.vehicle(conn, scope, vehicleId);
    const r = this.range(q);
    const stops = await this.stopsFor(conn, vehicleId, r, q.min_minutes);
    return { from: r.from.toISOString(), to: r.to.toISOString(), summary: summarizeStops(stops), data: stops };
  }

  // ── Summary ──────────────────────────────────────────────────────────────────

  private async gpsDistanceKm(conn: Queryable, vehicleId: string, from: Date, to: Date): Promise<number> {
    const [row] = await conn.query(
      `SELECT COALESCE(sum(d), 0)::float8 AS km FROM (
         SELECT 2 * 6371 * asin(least(1, sqrt(power(sin(radians(lat - plat) / 2), 2)
                + cos(radians(lat)) * cos(radians(plat)) * power(sin(radians(lon - plon) / 2), 2)))) AS d,
                extract(epoch FROM fix_time - pt) AS dt
           FROM (SELECT lat::float8 AS lat, lon::float8 AS lon, fix_time,
                        lag(lat::float8) OVER w AS plat, lag(lon::float8) OVER w AS plon, lag(fix_time) OVER w AS pt
                   FROM fleet_positions WHERE vehicle_id = $1 AND fix_time >= $2 AND fix_time < $3
                 WINDOW w AS (ORDER BY fix_time)) x
          WHERE plat IS NOT NULL) y
        WHERE dt > 0 AND d * 3600.0 / dt <= 300`,
      [vehicleId, from, to],
    );
    return Math.round(num(row?.km) * 100) / 100;
  }

  /**
   * Totals for the range: distance, driving, idling and parking, trips, fuel and consumption,
   * charging (EV), alerts by type and severity, geofence events, services, costs, incidents,
   * and the same per day (in the user's time zone).
   */
  async vehicleSummary(ctx: CatalogContext, vehicleId: string, q: { from?: string; to?: string; tz?: string; min_minutes?: number }) {
    const { conn, scope } = await this.open(ctx);
    const v = await this.vehicle(conn, scope, vehicleId);
    const r = this.range(q);
    const tz = await this.zone(conn, r.tz);
    const P = [vehicleId, r.from, r.to];

    const [trips] = await conn.query(
      `SELECT count(*)::int AS count, COALESCE(sum(distance_km), 0)::float8 AS distance_km,
              COALESCE(sum(COALESCE(duration_seconds, extract(epoch FROM COALESCE(end_time, now()) - start_time))), 0)::float8 AS duration_seconds,
              COALESCE(sum(idle_seconds), 0)::float8 AS idle_seconds, COALESCE(max(max_speed), 0)::float8 AS max_speed
         FROM fleet_trips
        WHERE vehicle_id = $1 AND start_time < $3 AND COALESCE(end_time, now()) >= $2`,
      P,
    );
    const gpsKm = await this.gpsDistanceKm(conn, vehicleId, r.from, r.to);
    const stops = await this.stopsFor(conn, vehicleId, r, q.min_minutes);
    const [fuel] = await conn.query(
      `SELECT count(*)::int AS count, COALESCE(sum(litres), 0)::float8 AS litres,
              COALESCE(sum(COALESCE(total_cost, litres * price_per_litre)), 0)::float8 AS cost
         FROM fleet_fuel_logs WHERE vehicle_id = $1 AND logged_at >= $2 AND logged_at < $3`,
      P,
    );
    const [charging] = await conn.query(
      `SELECT count(*)::int AS count, COALESCE(sum(kwh), 0)::float8 AS kwh, COALESCE(sum(cost), 0)::float8 AS cost,
              COALESCE(sum(extract(epoch FROM COALESCE(ended_at, started_at) - started_at)), 0)::float8 AS seconds
         FROM fleet_ev_charging_sessions WHERE vehicle_id = $1 AND started_at >= $2 AND started_at < $3`,
      P,
    );
    const alertsByType: Row[] = await conn.query(
      `SELECT alert_type, severity::text AS severity, count(*)::int AS count
         FROM fleet_alerts WHERE vehicle_id = $1 AND created_at >= $2 AND created_at < $3
        GROUP BY alert_type, severity ORDER BY count(*) DESC`,
      P,
    );
    const geofences: Row[] = await conn.query(
      `SELECT event_type::text AS event_type, count(*)::int AS count
         FROM fleet_geofence_events WHERE vehicle_id = $1 AND occurred_at >= $2 AND occurred_at < $3 GROUP BY event_type`,
      P,
    );
    const [services] = await conn.query(
      `SELECT count(*)::int AS count, COALESCE(sum(cost), 0)::float8 AS cost
         FROM fleet_service_logs WHERE vehicle_id = $1 AND service_date >= ($2::timestamptz AT TIME ZONE $4)::date
          AND service_date < ($3::timestamptz AT TIME ZONE $4)::date`,
      [...P, tz],
    );
    const costs: Row[] = await conn.query(
      `SELECT cost_type::text AS cost_type, COALESCE(sum(amount), 0)::float8 AS amount
         FROM fleet_costs WHERE vehicle_id = $1 AND date >= ($2::timestamptz AT TIME ZONE $4)::date
          AND date < ($3::timestamptz AT TIME ZONE $4)::date GROUP BY cost_type`,
      [...P, tz],
    );
    const [incidents] = await conn.query(
      `SELECT count(*)::int AS count, COALESCE(sum(cost), 0)::float8 AS cost
         FROM fleet_incidents WHERE vehicle_id = $1 AND date >= ($2::timestamptz AT TIME ZONE $4)::date
          AND date < ($3::timestamptz AT TIME ZONE $4)::date`,
      [...P, tz],
    );
    const days = await this.daily(conn, vehicleId, r, tz);

    const distance = gpsKm > 0 ? gpsKm : num(trips.distance_km);
    const stopSummary = summarizeStops(stops);
    const alertTotals = { total: 0, critical: 0, high: 0, medium: 0, low: 0, info: 0 } as Record<string, number>;
    for (const a of alertsByType) {
      alertTotals.total += num(a.count);
      alertTotals[String(a.severity)] = (alertTotals[String(a.severity)] ?? 0) + num(a.count);
    }
    return {
      vehicle: { id: v.id, plate: v.plate, make: v.make, model: v.model, powertrain: v.powertrain },
      from: r.from.toISOString(),
      to: r.to.toISOString(),
      tz,
      distance_km: distance,
      trip_distance_km: Math.round(num(trips.distance_km) * 100) / 100,
      gps_distance_km: gpsKm,
      trips: {
        count: num(trips.count),
        driving_seconds: Math.max(0, Math.round(num(trips.duration_seconds) - num(trips.idle_seconds))),
        idle_seconds: Math.round(num(trips.idle_seconds)),
        max_speed: Math.round(num(trips.max_speed) * 10) / 10,
        // average while driving (idling left out)
        avg_speed: num(trips.duration_seconds) - num(trips.idle_seconds) > 0
          ? Math.round((num(trips.distance_km) / ((num(trips.duration_seconds) - num(trips.idle_seconds)) / 3600)) * 10) / 10 : 0,
      },
      stops: stopSummary,
      fuel: {
        count: num(fuel.count),
        litres: Math.round(num(fuel.litres) * 100) / 100,
        cost: Math.round(num(fuel.cost) * 100) / 100,
        litres_per_100km: per100km(num(fuel.litres), distance),
      },
      charging: {
        count: num(charging.count),
        kwh: Math.round(num(charging.kwh) * 100) / 100,
        cost: Math.round(num(charging.cost) * 100) / 100,
        seconds: Math.round(num(charging.seconds)),
        kwh_per_100km: per100km(num(charging.kwh), distance),
      },
      alerts: { ...alertTotals, by_type: alertsByType },
      geofence_events: geofences,
      services: { count: num(services.count), cost: num(services.cost) },
      costs: { total: costs.reduce((s, c) => s + num(c.amount), 0), by_type: costs },
      incidents: { count: num(incidents.count), cost: num(incidents.cost) },
      days,
    };
  }

  /** Per day of the range (user's time zone): distance, trips, driving time, fuel, charging, alerts. */
  private async daily(conn: Queryable, vehicleId: string, r: HistoryRange, tz: string) {
    const rows: Row[] = await conn.query(
      `WITH d AS (
         SELECT generate_series(date_trunc('day', $2::timestamptz AT TIME ZONE $4),
                                date_trunc('day', ($3::timestamptz - interval '1 second') AT TIME ZONE $4), interval '1 day')::date AS day
       )
       SELECT d.day::text AS day,
              COALESCE(t.count, 0) AS trips, COALESCE(t.km, 0)::float8 AS distance_km, COALESCE(t.secs, 0)::float8 AS driving_seconds,
              COALESCE(f.litres, 0)::float8 AS fuel_litres, COALESCE(f.cost, 0)::float8 AS fuel_cost,
              COALESCE(c.kwh, 0)::float8 AS charging_kwh, COALESCE(a.count, 0) AS alerts
         FROM d
         LEFT JOIN (SELECT (start_time AT TIME ZONE $4)::date AS day, count(*)::int AS count, sum(distance_km) AS km,
                           sum(GREATEST(COALESCE(duration_seconds, 0) - COALESCE(idle_seconds, 0), 0)) AS secs
                      FROM fleet_trips WHERE vehicle_id = $1 AND start_time >= $2 AND start_time < $3 GROUP BY 1) t ON t.day = d.day
         LEFT JOIN (SELECT (logged_at AT TIME ZONE $4)::date AS day, sum(litres) AS litres, sum(COALESCE(total_cost, litres * price_per_litre)) AS cost
                      FROM fleet_fuel_logs WHERE vehicle_id = $1 AND logged_at >= $2 AND logged_at < $3 GROUP BY 1) f ON f.day = d.day
         LEFT JOIN (SELECT (started_at AT TIME ZONE $4)::date AS day, sum(kwh) AS kwh
                      FROM fleet_ev_charging_sessions WHERE vehicle_id = $1 AND started_at >= $2 AND started_at < $3 GROUP BY 1) c ON c.day = d.day
         LEFT JOIN (SELECT (created_at AT TIME ZONE $4)::date AS day, count(*)::int AS count
                      FROM fleet_alerts WHERE vehicle_id = $1 AND created_at >= $2 AND created_at < $3 GROUP BY 1) a ON a.day = d.day
        ORDER BY d.day`,
      [vehicleId, r.from, r.to, tz],
    );
    return rows.map((x) => ({
      day: String(x.day),
      trips: num(x.trips),
      distance_km: Math.round(num(x.distance_km) * 100) / 100,
      driving_seconds: Math.round(num(x.driving_seconds)),
      fuel_litres: Math.round(num(x.fuel_litres) * 100) / 100,
      fuel_cost: Math.round(num(x.fuel_cost) * 100) / 100,
      charging_kwh: Math.round(num(x.charging_kwh) * 100) / 100,
      alerts: num(x.alerts),
    }));
  }

  // ── Timeline ─────────────────────────────────────────────────────────────────

  /** Everything that happened to the vehicle in the range, newest first. */
  async vehicleTimeline(ctx: CatalogContext, vehicleId: string, q: { from?: string; to?: string; limit?: number; min_minutes?: number }) {
    const { conn, scope } = await this.open(ctx);
    await this.vehicle(conn, scope, vehicleId);
    const r = this.range(q);
    const P = [vehicleId, r.from, r.to];
    const items: TimelineItem[] = [];

    const trips: Row[] = await conn.query(
      `SELECT id, start_time, end_time, distance_km, max_speed, duration_seconds, start_lat, start_lon, status
         FROM fleet_trips WHERE vehicle_id = $1 AND start_time < $3 AND COALESCE(end_time, now()) >= $2`,
      P,
    );
    for (const t of trips) {
      const secs = num(t.duration_seconds) || (t.end_time ? (new Date(String(t.end_time)).getTime() - new Date(String(t.start_time)).getTime()) / 1000 : 0);
      items.push({
        kind: 'trip', at: iso(t.start_time) as string, end: iso(t.end_time), ref_id: String(t.id),
        title: `Trip ${num(t.distance_km).toFixed(1)} km${t.status === 'active' ? ' (driving now)' : ''}`,
        detail: `${durationText(secs)}, max ${Math.round(num(t.max_speed))} km/h`,
        lat: t.start_lat === null ? null : num(t.start_lat), lon: t.start_lon === null ? null : num(t.start_lon),
      });
    }
    for (const s of await this.stopsFor(conn, vehicleId, r, q.min_minutes)) {
      items.push({
        kind: s.kind, at: s.start_time, end: s.end_time,
        title: `${s.kind === 'idle' ? 'Idling' : 'Parked'} ${durationText(s.duration_seconds)}${s.ongoing ? ' (still)' : ''}`,
        lat: s.lat, lon: s.lon,
      });
    }
    for (const f of await conn.query(
      `SELECT id, logged_at, litres, total_cost, price_per_litre, station, odometer_km FROM fleet_fuel_logs
        WHERE vehicle_id = $1 AND logged_at >= $2 AND logged_at < $3`, P) as Row[]) {
      items.push({
        kind: 'refuel', at: iso(f.logged_at) as string, ref_id: String(f.id),
        title: `Refuel ${num(f.litres).toFixed(1)} L`,
        detail: [f.station, f.total_cost !== null ? `${num(f.total_cost).toFixed(2)} ETB` : null, f.odometer_km !== null ? `${num(f.odometer_km)} km` : null].filter(Boolean).join(' · ') || null,
      });
    }
    for (const c of await conn.query(
      `SELECT id, started_at, ended_at, kwh, cost, start_soc, end_soc, location FROM fleet_ev_charging_sessions
        WHERE vehicle_id = $1 AND started_at >= $2 AND started_at < $3`, P) as Row[]) {
      items.push({
        kind: 'charging', at: iso(c.started_at) as string, end: iso(c.ended_at), ref_id: String(c.id),
        title: `Charging ${num(c.kwh).toFixed(1)} kWh`,
        detail: [c.start_soc !== null && c.end_soc !== null ? `${num(c.start_soc)}% → ${num(c.end_soc)}%` : null, c.location, c.cost !== null ? `${num(c.cost).toFixed(2)} ETB` : null].filter(Boolean).join(' · ') || null,
      });
    }
    for (const a of await conn.query(
      `SELECT id, created_at, alert_type, severity::text AS severity, message, data FROM fleet_alerts
        WHERE vehicle_id = $1 AND created_at >= $2 AND created_at < $3`, P) as Row[]) {
      const data = (typeof a.data === 'string' ? JSON.parse(a.data) : a.data ?? {}) as Row;
      items.push({
        kind: 'alert', at: iso(a.created_at) as string, ref_id: String(a.id), severity: String(a.severity),
        title: String(a.message ?? a.alert_type), detail: String(a.alert_type),
        lat: data.lat === undefined || data.lat === null ? null : num(data.lat), lon: data.lon === undefined || data.lon === null ? null : num(data.lon),
      });
    }
    for (const g of await conn.query(
      `SELECT e.id, e.occurred_at, e.event_type::text AS event_type, e.lat, e.lon, g.name
         FROM fleet_geofence_events e LEFT JOIN fleet_geofences g ON g.id = e.geofence_id
        WHERE e.vehicle_id = $1 AND e.occurred_at >= $2 AND e.occurred_at < $3`, P) as Row[]) {
      items.push({
        kind: 'geofence', at: iso(g.occurred_at) as string, ref_id: String(g.id),
        title: `${g.event_type === 'exit' ? 'Left' : g.event_type === 'enter' ? 'Entered' : String(g.event_type)} ${g.name ?? 'geofence'}`,
        lat: g.lat === null ? null : num(g.lat), lon: g.lon === null ? null : num(g.lon),
      });
    }
    for (const s of await conn.query(
      `SELECT id, service_date, cost, workshop, odometer_km, parts_description FROM fleet_service_logs
        WHERE vehicle_id = $1 AND service_date >= $2::date AND service_date < $3::date + 1`, P) as Row[]) {
      items.push({
        kind: 'service', at: iso(s.service_date) as string, all_day: true, ref_id: String(s.id),
        title: `Service${s.workshop ? ` at ${s.workshop}` : ''}`,
        detail: [s.parts_description, s.cost !== null ? `${num(s.cost).toFixed(2)} ETB` : null].filter(Boolean).join(' · ') || null,
      });
    }
    for (const c of await conn.query(
      `SELECT id, date, cost_type::text AS cost_type, amount, description FROM fleet_costs
        WHERE vehicle_id = $1 AND date >= $2::date AND date < $3::date + 1`, P) as Row[]) {
      items.push({
        kind: 'cost', at: iso(c.date) as string, all_day: true, ref_id: String(c.id),
        title: `Cost: ${c.cost_type} ${num(c.amount).toFixed(2)} ETB`, detail: (c.description as string) ?? null,
      });
    }
    for (const i of await conn.query(
      `SELECT id, date, incident_type::text AS incident_type, description, cost FROM fleet_incidents
        WHERE vehicle_id = $1 AND date >= $2::date AND date < $3::date + 1`, P) as Row[]) {
      items.push({
        kind: 'incident', at: iso(i.date) as string, all_day: true, ref_id: String(i.id),
        title: `Incident: ${i.incident_type}`, detail: (i.description as string) ?? null,
      });
    }
    const limit = Math.min(Math.max(q.limit ?? 300, 1), 1000);
    const merged = mergeTimeline(items, limit);
    return { from: r.from.toISOString(), to: r.to.toISOString(), total: items.length, data: merged };
  }

  /** Geofence enter/exit events of the vehicle in the range, newest first. */
  async vehicleGeofenceEvents(ctx: CatalogContext, vehicleId: string, q: { from?: string; to?: string }) {
    const { conn, scope } = await this.open(ctx);
    await this.vehicle(conn, scope, vehicleId);
    const r = this.range(q);
    const data = await conn.query(
      `SELECT e.id, e.occurred_at, e.event_type::text AS event_type, e.lat::float8 AS lat, e.lon::float8 AS lon, e.speed::float8 AS speed,
              e.geofence_id, g.name AS geofence_name
         FROM fleet_geofence_events e LEFT JOIN fleet_geofences g ON g.id = e.geofence_id
        WHERE e.vehicle_id = $1 AND e.occurred_at >= $2 AND e.occurred_at < $3
        ORDER BY e.occurred_at DESC LIMIT 1000`,
      [vehicleId, r.from, r.to],
    );
    return { from: r.from.toISOString(), to: r.to.toISOString(), data };
  }

  // ── Fleet report ─────────────────────────────────────────────────────────────

  /** One row per vehicle for the range: distance, trips, driving, idling, parking, fuel, charging, alerts, costs. */
  async fleetReport(ctx: CatalogContext, q: { from?: string; to?: string; tz?: string; group_id?: string; vehicle_id?: string }) {
    const { conn, scope } = await this.open(ctx);
    const r = this.range(q);
    if (r.to.getTime() - r.from.getTime() > FLEET_REPORT_MAX_DAYS * 24 * 3600 * 1000) {
      throw new BadRequestException(`The fleet report covers at most ${FLEET_REPORT_MAX_DAYS - 1} days; pick one vehicle for a longer range`);
    }
    const params: unknown[] = [r.from, r.to, q.group_id ?? null, q.vehicle_id ?? null];
    const where = [`v.status::text <> 'archived'`, `($3::uuid IS NULL OR v.group_id = $3)`, `($4::uuid IS NULL OR v.id = $4)`];
    const f = companyFilter(scope, 'v', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const rows: Row[] = await conn.query(
      `WITH veh AS (SELECT v.id, v.plate, v.make, v.model, v.powertrain::text AS powertrain, v.group_id FROM fleet_vehicles v WHERE ${where.join(' AND ')}),
       pos AS (
         SELECT p.vehicle_id, p.fix_time, COALESCE(p.speed, 0)::float8 AS speed, p.ignition, p.lat::float8 AS lat, p.lon::float8 AS lon,
                lead(p.fix_time) OVER w AS next_time, lead(p.lat::float8) OVER w AS next_lat, lead(p.lon::float8) OVER w AS next_lon
           FROM fleet_positions p JOIN veh ON veh.id = p.vehicle_id
          WHERE p.fix_time >= $1 AND p.fix_time < $2
         WINDOW w AS (PARTITION BY p.vehicle_id ORDER BY p.fix_time)
       ), st AS (
         SELECT *, (speed < 2 OR (next_time - fix_time > make_interval(mins => ${SILENT_GAP_MINUTES})
                    AND abs(next_lat - lat) < 0.003 AND abs(next_lon - lon) < 0.003)) AS still FROM pos
       ), grp AS (
         SELECT *, sum(CASE WHEN still THEN 0 ELSE 1 END) OVER (PARTITION BY vehicle_id ORDER BY fix_time) AS g FROM st
       ), stops AS (
         SELECT vehicle_id, extract(epoch FROM max(COALESCE(next_time, LEAST(now(), $2::timestamptz))) - min(fix_time)) AS secs,
                bool_or(ignition IS TRUE) AND bool_or(ignition IS NOT NULL) AS idle
           FROM grp WHERE still GROUP BY vehicle_id, g
       ), stop_tot AS (
         SELECT vehicle_id,
                count(*) FILTER (WHERE NOT idle AND secs >= ${DEFAULT_MIN_STOP_MINUTES * 60})::int AS parking_count,
                COALESCE(sum(secs) FILTER (WHERE NOT idle AND secs >= ${DEFAULT_MIN_STOP_MINUTES * 60}), 0)::float8 AS parking_seconds,
                COALESCE(sum(secs) FILTER (WHERE idle AND secs >= ${DEFAULT_MIN_STOP_MINUTES * 60}), 0)::float8 AS idle_stop_seconds
           FROM stops GROUP BY vehicle_id
       ), tr AS (
         SELECT vehicle_id, count(*)::int AS trips, COALESCE(sum(distance_km), 0)::float8 AS km,
                COALESCE(sum(GREATEST(COALESCE(duration_seconds, 0) - COALESCE(idle_seconds, 0), 0)), 0)::float8 AS driving_seconds,
                COALESCE(sum(idle_seconds), 0)::float8 AS idle_seconds, COALESCE(max(max_speed), 0)::float8 AS max_speed
           FROM fleet_trips WHERE vehicle_id IN (SELECT id FROM veh) AND start_time < $2 AND COALESCE(end_time, now()) >= $1 GROUP BY vehicle_id
       ), fu AS (
         SELECT vehicle_id, COALESCE(sum(litres), 0)::float8 AS litres, COALESCE(sum(COALESCE(total_cost, litres * price_per_litre)), 0)::float8 AS cost
           FROM fleet_fuel_logs WHERE vehicle_id IN (SELECT id FROM veh) AND logged_at >= $1 AND logged_at < $2 GROUP BY vehicle_id
       ), ch AS (
         SELECT vehicle_id, COALESCE(sum(kwh), 0)::float8 AS kwh, COALESCE(sum(cost), 0)::float8 AS cost
           FROM fleet_ev_charging_sessions WHERE vehicle_id IN (SELECT id FROM veh) AND started_at >= $1 AND started_at < $2 GROUP BY vehicle_id
       ), al AS (
         SELECT vehicle_id, count(*)::int AS alerts, count(*) FILTER (WHERE severity::text IN ('critical', 'high'))::int AS serious
           FROM fleet_alerts WHERE vehicle_id IN (SELECT id FROM veh) AND created_at >= $1 AND created_at < $2 GROUP BY vehicle_id
       ), co AS (
         SELECT vehicle_id, COALESCE(sum(amount), 0)::float8 AS amount
           FROM fleet_costs WHERE vehicle_id IN (SELECT id FROM veh) AND date >= $1::date AND date < $2::date + 1 GROUP BY vehicle_id
       )
       SELECT veh.*, COALESCE(tr.trips, 0) AS trips, COALESCE(tr.km, 0) AS distance_km, COALESCE(tr.driving_seconds, 0) AS driving_seconds,
              GREATEST(COALESCE(tr.idle_seconds, 0), COALESCE(stop_tot.idle_stop_seconds, 0)) AS idle_seconds, COALESCE(tr.max_speed, 0) AS max_speed,
              COALESCE(stop_tot.parking_count, 0) AS parking_count, COALESCE(stop_tot.parking_seconds, 0) AS parking_seconds,
              COALESCE(fu.litres, 0) AS fuel_litres, COALESCE(fu.cost, 0) AS fuel_cost, COALESCE(ch.kwh, 0) AS charging_kwh,
              COALESCE(ch.cost, 0) AS charging_cost, COALESCE(al.alerts, 0) AS alerts, COALESCE(al.serious, 0) AS serious_alerts,
              COALESCE(co.amount, 0) AS other_costs
         FROM veh
         LEFT JOIN tr ON tr.vehicle_id = veh.id LEFT JOIN stop_tot ON stop_tot.vehicle_id = veh.id
         LEFT JOIN fu ON fu.vehicle_id = veh.id LEFT JOIN ch ON ch.vehicle_id = veh.id
         LEFT JOIN al ON al.vehicle_id = veh.id LEFT JOIN co ON co.vehicle_id = veh.id
        ORDER BY COALESCE(tr.km, 0) DESC, veh.plate`,
      params,
    );
    const data = rows.map((x) => {
      const km = Math.round(num(x.distance_km) * 100) / 100;
      return {
        vehicle_id: x.id, plate: x.plate, make: x.make, model: x.model, powertrain: x.powertrain, group_id: x.group_id,
        trips: num(x.trips), distance_km: km,
        driving_seconds: Math.round(num(x.driving_seconds)), idle_seconds: Math.round(num(x.idle_seconds)),
        max_speed: Math.round(num(x.max_speed) * 10) / 10,
        parking_count: num(x.parking_count), parking_seconds: Math.round(num(x.parking_seconds)),
        fuel_litres: Math.round(num(x.fuel_litres) * 100) / 100, fuel_cost: Math.round(num(x.fuel_cost) * 100) / 100,
        litres_per_100km: per100km(num(x.fuel_litres), km),
        charging_kwh: Math.round(num(x.charging_kwh) * 100) / 100, charging_cost: Math.round(num(x.charging_cost) * 100) / 100,
        alerts: num(x.alerts), serious_alerts: num(x.serious_alerts), other_costs: Math.round(num(x.other_costs) * 100) / 100,
      };
    });
    const totals = data.reduce(
      (t, d) => ({
        vehicles: t.vehicles + 1, trips: t.trips + d.trips, distance_km: t.distance_km + d.distance_km,
        driving_seconds: t.driving_seconds + d.driving_seconds, idle_seconds: t.idle_seconds + d.idle_seconds,
        parking_count: t.parking_count + d.parking_count, fuel_litres: t.fuel_litres + d.fuel_litres, fuel_cost: t.fuel_cost + d.fuel_cost,
        charging_kwh: t.charging_kwh + d.charging_kwh, charging_cost: t.charging_cost + d.charging_cost, alerts: t.alerts + d.alerts,
        other_costs: t.other_costs + d.other_costs,
      }),
      { vehicles: 0, trips: 0, distance_km: 0, driving_seconds: 0, idle_seconds: 0, parking_count: 0, fuel_litres: 0, fuel_cost: 0, charging_kwh: 0, charging_cost: 0, alerts: 0, other_costs: 0 },
    );
    return { from: r.from.toISOString(), to: r.to.toISOString(), totals, data };
  }

  /** The fleet report as CSV (Excel opens it; UTF-8 with BOM for Amharic plates and names). */
  async fleetReportCsv(ctx: CatalogContext, q: { from?: string; to?: string; tz?: string; group_id?: string; vehicle_id?: string }) {
    const rep = await this.fleetReport(ctx, q);
    const head = ['Plate', 'Make', 'Model', 'Powertrain', 'Trips', 'Distance (km)', 'Driving (h)', 'Idling (h)', 'Max speed (km/h)',
      'Parking stops', 'Parked (h)', 'Fuel (L)', 'Fuel cost', 'L/100 km', 'Charging (kWh)', 'Charging cost', 'Alerts', 'Critical/high alerts', 'Other costs'];
    const h = (s: number) => (s / 3600).toFixed(2);
    const cell = (v: unknown) => {
      const s = v === null || v === undefined ? '' : String(v);
      return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [head.join(',')];
    for (const d of rep.data) {
      lines.push([d.plate, d.make, d.model, d.powertrain, d.trips, d.distance_km, h(d.driving_seconds), h(d.idle_seconds), d.max_speed,
        d.parking_count, h(d.parking_seconds), d.fuel_litres, d.fuel_cost, d.litres_per_100km ?? '', d.charging_kwh, d.charging_cost,
        d.alerts, d.serious_alerts, d.other_costs].map(cell).join(','));
    }
    return { filename: `fleet-report_${rep.from.slice(0, 10)}_${rep.to.slice(0, 10)}.csv`, content: '﻿' + lines.join('\r\n') + '\r\n' };
  }
}
