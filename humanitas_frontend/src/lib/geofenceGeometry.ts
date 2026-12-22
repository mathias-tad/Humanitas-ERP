/**
 * Geofence shapes drawn on the map, and the geometry sent to the server.
 * A circle is stored as a GeoJSON Point with radius_meters; a polygon as a closed GeoJSON Polygon ([lng, lat]).
 * The tracker (fleet-geofence.service) reads both forms.
 */

export type LatLng = { lat: number; lng: number };
export type GeofenceShape =
  | { type: 'circle'; center: LatLng; radius: number }
  | { type: 'polygon'; points: LatLng[] };

const EARTH_RADIUS_M = 6_371_000;
const rad = (d: number) => (d * Math.PI) / 180;

/** Metres between two points (haversine). */
export function distanceMeters(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The point `meters` east of `p` (where the radius handle of a circle sits). */
export function eastOf(p: LatLng, meters: number): LatLng {
  const dLng = (meters / (EARTH_RADIUS_M * Math.cos(rad(p.lat)))) * (180 / Math.PI);
  return { lat: p.lat, lng: p.lng + dLng };
}

/** Projects to local metres around `origin` (accurate enough for a geofence a few km across). */
function project(p: LatLng, origin: LatLng): [number, number] {
  return [rad(p.lng - origin.lng) * EARTH_RADIUS_M * Math.cos(rad(origin.lat)), rad(p.lat - origin.lat) * EARTH_RADIUS_M];
}

/** Area of a polygon in square metres. */
export function polygonAreaM2(points: LatLng[]): number {
  if (points.length < 3) return 0;
  const xy = points.map((p) => project(p, points[0]));
  let sum = 0;
  for (let i = 0; i < xy.length; i++) {
    const [x1, y1] = xy[i];
    const [x2, y2] = xy[(i + 1) % xy.length];
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) / 2;
}

function segmentsCross(a: [number, number], b: [number, number], c: [number, number], d: [number, number]): boolean {
  const cross = (o: [number, number], p: [number, number], q: [number, number]) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/** True when two edges of the polygon cross (a figure-eight), which makes "inside" meaningless. */
export function selfIntersects(points: LatLng[]): boolean {
  const n = points.length;
  if (n < 4) return false;
  const xy = points.map((p) => project(p, points[0]));
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (j === i + 1 || (i === 0 && j === n - 1)) continue; // neighbouring edges share a corner
      if (segmentsCross(xy[i], xy[(i + 1) % n], xy[j], xy[(j + 1) % n])) return true;
    }
  }
  return false;
}

/** Why the shape cannot be saved, or null when it can. */
export function shapeProblem(shape: GeofenceShape | null): string | null {
  if (!shape) return 'Draw the geofence on the map first.';
  if (shape.type === 'circle') {
    if (!Number.isFinite(shape.center.lat) || Math.abs(shape.center.lat) > 90 || !Number.isFinite(shape.center.lng) || Math.abs(shape.center.lng) > 180)
      return 'The centre is not a valid place.';
    if (!(shape.radius >= 10)) return 'The radius must be at least 10 m.';
    if (shape.radius > 100_000) return 'The radius can be at most 100 km.';
    return null;
  }
  if (shape.points.length < 3) return 'A polygon needs at least 3 corners.';
  if (selfIntersects(shape.points)) return 'The edges cross each other: move a corner so the outline does not cross itself.';
  if (polygonAreaM2(shape.points) < 100) return 'The polygon is too small.';
  return null;
}

const round = (n: number) => Math.round(n * 1e6) / 1e6;

/** What the server stores for a shape. */
export function shapeToPayload(shape: GeofenceShape): { type: 'circle' | 'polygon'; geometry: unknown; radius_meters: number | null } {
  if (shape.type === 'circle') {
    return {
      type: 'circle',
      geometry: { type: 'Point', coordinates: [round(shape.center.lng), round(shape.center.lat)] },
      radius_meters: Math.round(shape.radius * 100) / 100,
    };
  }
  const ring = shape.points.map((p) => [round(p.lng), round(p.lat)]);
  ring.push([...ring[0]]);
  return { type: 'polygon', geometry: { type: 'Polygon', coordinates: [ring] }, radius_meters: null };
}

const num = (v: unknown) => (v == null || v === '' ? NaN : Number(v));
const point = (lat: unknown, lng: unknown): LatLng | null => {
  const p = { lat: num(lat), lng: num(lng) };
  return Number.isFinite(p.lat) && Number.isFinite(p.lng) ? p : null;
};

/** A stored geofence as a shape, whatever form its geometry was saved in (GeoJSON, {center:{lat,lon}}, [{lat,lon}], [[lat,lng]]). */
export function geofenceToShape(gf: { type?: string | null; geometry?: unknown; radius_meters?: unknown }): GeofenceShape | null {
  const g = gf.geometry as Record<string, unknown> | unknown[] | null | undefined;
  if (!g) return null;
  if (gf.type === 'polygon') {
    let list: unknown[] = [];
    let lngFirst = false;
    if (!Array.isArray(g) && g.type === 'Polygon' && Array.isArray(g.coordinates)) {
      list = ((g.coordinates as unknown[])[0] as unknown[]) ?? [];
      lngFirst = true;
    } else if (Array.isArray(g)) list = g;
    else if (Array.isArray(g.points)) list = g.points as unknown[];
    const points = list
      .map((p) => {
        if (Array.isArray(p)) return lngFirst ? point(p[1], p[0]) : point(p[0], p[1]);
        const o = p as Record<string, unknown>;
        return point(o.lat ?? o.latitude, o.lng ?? o.lon ?? o.longitude);
      })
      .filter((p): p is LatLng => p != null);
    if (points.length > 1 && points[0].lat === points.at(-1)!.lat && points[0].lng === points.at(-1)!.lng) points.pop();
    return points.length >= 3 ? { type: 'polygon', points } : null;
  }
  if (Array.isArray(g)) return null;
  let center: LatLng | null = null;
  if (g.type === 'Point' && Array.isArray(g.coordinates)) center = point(g.coordinates[1], g.coordinates[0]);
  else {
    const c = (g.center ?? g) as Record<string, unknown> | unknown[];
    center = Array.isArray(c) ? point(c[0], c[1]) : point(c.lat ?? c.latitude, c.lng ?? c.lon ?? c.longitude);
  }
  const radius = num(gf.radius_meters ?? (g as Record<string, unknown>).radius);
  return center && radius > 0 ? { type: 'circle', center, radius } : null;
}

/** "850 m" / "1.25 km" */
export function formatDistance(m: number): string {
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(m < 10_000 ? 2 : 1)} km`;
}

/** "4,200 m²" / "1.35 km²" */
export function formatArea(m2: number): string {
  return m2 < 1_000_000 ? `${Math.round(m2).toLocaleString('en-US')} m²` : `${(m2 / 1_000_000).toFixed(2)} km²`;
}

/** A one-line description of a shape for the editor panel. */
export function describeShape(shape: GeofenceShape): string {
  if (shape.type === 'circle') return `Circle, radius ${formatDistance(shape.radius)}, area ${formatArea(Math.PI * shape.radius ** 2)}`;
  return `Polygon, ${shape.points.length} corners, area ${formatArea(polygonAreaM2(shape.points))}`;
}
