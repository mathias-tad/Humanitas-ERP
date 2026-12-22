import { describe, expect, it } from 'vitest';
import {
  describeShape,
  distanceMeters,
  eastOf,
  geofenceToShape,
  polygonAreaM2,
  selfIntersects,
  shapeProblem,
  shapeToPayload,
} from './geofenceGeometry';

const square = [
  { lat: 9.0, lng: 38.75 },
  { lat: 9.0, lng: 38.76 },
  { lat: 9.01, lng: 38.76 },
  { lat: 9.01, lng: 38.75 },
];

describe('geofence geometry', () => {
  it('measures distances and places the radius handle east of the centre', () => {
    const c = { lat: 9.02, lng: 38.75 };
    expect(distanceMeters(c, eastOf(c, 500))).toBeCloseTo(500, 0);
    expect(distanceMeters({ lat: 0, lng: 0 }, { lat: 1, lng: 0 })).toBeCloseTo(111_195, -2);
  });

  it('measures polygon area and finds crossing edges', () => {
    // 0.01° x 0.01° near Addis: about 1.1 km x 1.1 km
    expect(polygonAreaM2(square) / 1e6).toBeCloseTo(1.21, 1);
    expect(selfIntersects(square)).toBe(false);
    const bowTie = [square[0], square[2], square[1], square[3]];
    expect(selfIntersects(bowTie)).toBe(true);
    expect(shapeProblem({ type: 'polygon', points: bowTie })).toMatch(/cross/);
  });

  it('says what keeps a shape from being saved', () => {
    expect(shapeProblem(null)).toMatch(/Draw/);
    expect(shapeProblem({ type: 'circle', center: { lat: 9, lng: 38 }, radius: 5 })).toMatch(/at least 10 m/);
    expect(shapeProblem({ type: 'circle', center: { lat: 95, lng: 38 }, radius: 50 })).toMatch(/centre/);
    expect(shapeProblem({ type: 'polygon', points: square.slice(0, 2) })).toMatch(/3 corners/);
    expect(shapeProblem({ type: 'polygon', points: square })).toBeNull();
    expect(shapeProblem({ type: 'circle', center: { lat: 9, lng: 38 }, radius: 250 })).toBeNull();
  });

  it('sends GeoJSON the tracker reads, and reads every stored form back', () => {
    const circle = shapeToPayload({ type: 'circle', center: { lat: 9.0212345678, lng: 38.7512345678 }, radius: 300.456 });
    expect(circle).toEqual({ type: 'circle', geometry: { type: 'Point', coordinates: [38.751235, 9.021235] }, radius_meters: 300.46 });
    const poly = shapeToPayload({ type: 'polygon', points: square });
    const ring = (poly.geometry as { coordinates: number[][][] }).coordinates[0];
    expect(ring).toHaveLength(5);
    expect(ring[0]).toEqual(ring[4]);
    expect(ring[1]).toEqual([38.76, 9.0]);
    expect(poly.radius_meters).toBeNull();

    expect(geofenceToShape({ type: 'polygon', geometry: poly.geometry })).toEqual({ type: 'polygon', points: square });
    expect(geofenceToShape({ type: 'circle', geometry: circle.geometry, radius_meters: '300.46' })).toEqual({
      type: 'circle', center: { lat: 9.021235, lng: 38.751235 }, radius: 300.46,
    });
    expect(geofenceToShape({ type: 'circle', geometry: { center: { lat: 9, lon: 38 } }, radius_meters: 100 })).toEqual({
      type: 'circle', center: { lat: 9, lng: 38 }, radius: 100,
    });
    expect(geofenceToShape({ type: 'polygon', geometry: [{ lat: 1, lon: 2 }, { lat: 1, lon: 3 }, { lat: 2, lon: 3 }] })?.type).toBe('polygon');
    expect(geofenceToShape({ type: 'polygon', geometry: [[1, 2], [1, 3], [2, 3]] })).toEqual({
      type: 'polygon', points: [{ lat: 1, lng: 2 }, { lat: 1, lng: 3 }, { lat: 2, lng: 3 }],
    });
    expect(geofenceToShape({ type: 'circle', geometry: null, radius_meters: 100 })).toBeNull();
    expect(geofenceToShape({ type: 'circle', geometry: { type: 'Point', coordinates: [38, 9] }, radius_meters: null })).toBeNull();
  });

  it('describes a shape for the editor', () => {
    expect(describeShape({ type: 'circle', center: { lat: 9, lng: 38 }, radius: 1500 })).toBe('Circle, radius 1.50 km, area 7.07 km²');
    expect(describeShape({ type: 'polygon', points: square })).toMatch(/^Polygon, 4 corners, area 1\.\d\d km²$/);
  });
});
