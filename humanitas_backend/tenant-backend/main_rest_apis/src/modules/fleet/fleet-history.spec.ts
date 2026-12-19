import { TRACKER_MODELS, ERP_RESERVED_PORTS, trackerPort, gatewayInfo } from './telematics/tracker-models';
import {
  historyRange, routeStep, routeDistanceKm, summarizeStops, mergeTimeline, durationText, per100km, haversineKm,
  MAX_ROUTE_POINTS, type Stop, type TimelineItem,
} from './fleet-history.rules';

describe('fleet history rules', () => {
  it('defaults to the last 24 hours and keeps a valid time zone', () => {
    const now = new Date('2026-12-15T09:00:00Z');
    const r = historyRange({ tz: 'Africa/Addis_Ababa' }, now);
    expect(r.to.toISOString()).toBe('2026-12-15T09:00:00.000Z');
    expect(r.from.toISOString()).toBe('2026-12-14T09:00:00.000Z');
    expect(r.tz).toBe('Africa/Addis_Ababa');
    expect(historyRange({ tz: "x'; drop table" }, now).tz).toBe('UTC');
  });

  it('refuses reversed, invalid and over-long ranges', () => {
    expect(() => historyRange({ from: '2026-12-15T00:00:00Z', to: '2026-12-14T00:00:00Z' })).toThrow('after its start');
    expect(() => historyRange({ from: 'nope', to: '2026-12-14T00:00:00Z' })).toThrow('not valid');
    expect(() => historyRange({ from: '2024-01-01T00:00:00Z', to: '2026-01-01T00:00:00Z' })).toThrow('at most');
    expect(historyRange({ from: '2026-01-01T00:00:00Z', to: '2027-01-01T00:00:00Z' }).tz).toBe('UTC');
  });

  it('thins long routes evenly', () => {
    expect(routeStep(1500, 2000)).toBe(1);
    expect(routeStep(10000, 2000)).toBe(5);
    expect(routeStep(10 ** 7, 10 ** 9)).toBe(Math.ceil(10 ** 7 / MAX_ROUTE_POINTS));
  });

  it('measures the route and skips GPS jumps', () => {
    const a = { t: '2026-12-15T08:00:00Z', lat: 9.0, lon: 38.75, speed: 40, bearing: 0, ignition: true };
    const b = { ...a, t: '2026-12-15T08:01:00Z', lat: 9.005 };
    const jump = { ...a, t: '2026-12-15T08:01:10Z', lat: 10.0 };
    const km = haversineKm(a, b);
    expect(km).toBeGreaterThan(0.5);
    expect(routeDistanceKm([a, b])).toBeCloseTo(km, 2);
    expect(routeDistanceKm([a, b, jump])).toBeCloseTo(km, 2);
  });

  it('totals parking and idling', () => {
    const stop = (kind: 'parking' | 'idle', secs: number): Stop => ({
      start_time: '2026-12-15T08:00:00Z', end_time: '2026-12-15T09:00:00Z', duration_seconds: secs, lat: 9, lon: 38, kind, ongoing: false,
    });
    expect(summarizeStops([stop('parking', 600), stop('parking', 7200), stop('idle', 300)])).toEqual({
      parking_count: 2, parking_seconds: 7800, idle_count: 1, idle_seconds: 300, longest_parking_seconds: 7200,
    });
  });

  it('orders the timeline newest first and caps it', () => {
    const items: TimelineItem[] = [
      { kind: 'trip', at: '2026-12-15T08:00:00Z', title: 'a' },
      { kind: 'refuel', at: '2026-12-15T10:00:00Z', title: 'b' },
      { kind: 'alert', at: '2026-12-15T09:00:00Z', title: 'c' },
    ];
    expect(mergeTimeline(items).map((i) => i.title)).toEqual(['b', 'c', 'a']);
    expect(mergeTimeline(items, 1)).toHaveLength(1);
  });

  it('formats durations and consumption', () => {
    expect(durationText(3600 + 5 * 60)).toBe('1 h 05 min');
    expect(durationText(7200)).toBe('2 h');
    expect(durationText(240)).toBe('4 min');
    expect(per100km(12, 100)).toBe(12);
    expect(per100km(5, 0.5)).toBeNull();
  });
});


describe('tracker ports', () => {
  it('never sends a tracker to a port the ERP services use', () => {
    for (const m of TRACKER_MODELS) expect(ERP_RESERVED_PORTS.includes(m.port ?? 0)).toBe(false);
  });
  it('has unique keys and a port per protocol', () => {
    expect(new Set(TRACKER_MODELS.map((m) => m.key)).size).toBe(TRACKER_MODELS.length);
    expect(trackerPort('teltonika')).toBe(5027);
    expect(trackerPort('gps103')).toBe(9001);
    expect(trackerPort(null)).toBeNull();
  });
  it('gives the GPS address from the server setting', () => {
    expect(gatewayInfo({ FLEET_GPS_HOST: ' gps.example.com ' }).host).toBe('gps.example.com');
    expect(gatewayInfo({}).host).toBeNull();
  });
});
