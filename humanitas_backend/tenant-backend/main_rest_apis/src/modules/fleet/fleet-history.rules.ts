/**
 * Vehicle history: the pure parts (date ranges, route thinning, stop and timeline shaping).
 * The SQL lives in fleet-history.service.ts; these functions are tested without a database.
 */
import { BadRequestException } from '@nestjs/common';

/** Longest range one request may cover (a year and a day, so a full year with its last day fits). */
export const MAX_RANGE_DAYS = 367;
/** Points a route may return; longer routes are thinned evenly (first and last point always kept). */
export const DEFAULT_ROUTE_POINTS = 2000;
export const MAX_ROUTE_POINTS = 5000;
/** A stop shorter than this is traffic, not a stop. */
export const DEFAULT_MIN_STOP_MINUTES = 3;
/** No message for this long while standing still (tracker asleep with the ignition off) is a stop too. */
export const SILENT_GAP_MINUTES = 10;

export interface HistoryRange {
  from: Date;
  to: Date;
  tz: string;
}

/**
 * The range a history request covers: [from, to). Without dates: the last 24 hours.
 * `from`/`to` are instants (the apps send the start of the first day and the start of the day
 * after the last, in the user's time zone). `tz` (IANA) is used for per-day totals.
 */
export function historyRange(q: { from?: string; to?: string; tz?: string }, now: Date = new Date()): HistoryRange {
  const to = q.to ? new Date(q.to) : now;
  const from = q.from ? new Date(q.from) : new Date(to.getTime() - 24 * 3600 * 1000);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) throw new BadRequestException('Dates are not valid');
  if (to.getTime() <= from.getTime()) throw new BadRequestException('The end of the range must be after its start');
  if (to.getTime() - from.getTime() > MAX_RANGE_DAYS * 24 * 3600 * 1000) {
    throw new BadRequestException(`A range can cover at most ${MAX_RANGE_DAYS - 2} days`);
  }
  const tz = q.tz && /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$|^UTC$/.test(q.tz) ? q.tz : 'UTC';
  return { from, to, tz };
}

/** Keep every n-th point so a route has at most `max` points. */
export function routeStep(total: number, max: number): number {
  const cap = Math.min(Math.max(Math.floor(max) || DEFAULT_ROUTE_POINTS, 2), MAX_ROUTE_POINTS);
  return total <= cap ? 1 : Math.ceil(total / cap);
}

const R_KM = 6371;
/** Great-circle distance in km. */
export function haversineKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface RoutePoint {
  t: string;
  lat: number;
  lon: number;
  speed: number;
  bearing: number | null;
  ignition: boolean | null;
}

/** Distance along the points, skipping jumps a vehicle cannot make (GPS glitches above 300 km/h). */
export function routeDistanceKm(points: RoutePoint[]): number {
  let km = 0;
  for (let i = 1; i < points.length; i++) {
    const d = haversineKm(points[i - 1], points[i]);
    const hours = (new Date(points[i].t).getTime() - new Date(points[i - 1].t).getTime()) / 3600000;
    if (hours > 0 && d / hours > 300) continue;
    km += d;
  }
  return Math.round(km * 100) / 100;
}

export interface Stop {
  start_time: string;
  end_time: string;
  duration_seconds: number;
  lat: number;
  lon: number;
  kind: 'parking' | 'idle';
  ongoing: boolean;
}

export interface StopSummary {
  parking_count: number;
  parking_seconds: number;
  idle_count: number;
  idle_seconds: number;
  longest_parking_seconds: number;
}

export function summarizeStops(stops: Stop[]): StopSummary {
  const s: StopSummary = { parking_count: 0, parking_seconds: 0, idle_count: 0, idle_seconds: 0, longest_parking_seconds: 0 };
  for (const st of stops) {
    if (st.kind === 'idle') {
      s.idle_count++;
      s.idle_seconds += st.duration_seconds;
    } else {
      s.parking_count++;
      s.parking_seconds += st.duration_seconds;
      s.longest_parking_seconds = Math.max(s.longest_parking_seconds, st.duration_seconds);
    }
  }
  return s;
}

export type TimelineKind =
  | 'trip' | 'parking' | 'idle' | 'refuel' | 'charging' | 'alert' | 'geofence' | 'service' | 'cost' | 'incident';

export interface TimelineItem {
  kind: TimelineKind;
  at: string;
  end?: string | null;
  title: string;
  detail?: string | null;
  lat?: number | null;
  lon?: number | null;
  ref_id?: string | null;
  severity?: string | null;
  /** Dated records (service, cost, incident): show the day, not a time. */
  all_day?: boolean;
}

/** Newest first; at most `limit` items. */
export function mergeTimeline(items: TimelineItem[], limit = 500): TimelineItem[] {
  return [...items]
    .filter((i) => i.at)
    .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
    .slice(0, limit);
}

/** "2 h 05 min" style duration for titles. */
export function durationText(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h && m) return `${h} h ${String(m).padStart(2, '0')} min`;
  if (h) return `${h} h`;
  return `${m} min`;
}

/** Litres per 100 km, or null when the distance is too short to say. */
export function per100km(amount: number, km: number): number | null {
  if (!km || km < 1) return null;
  return Math.round((amount / km) * 10000) / 100;
}
