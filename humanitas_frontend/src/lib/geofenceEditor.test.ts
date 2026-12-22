import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as L from 'leaflet';
import { GeofenceEditor, type EditorState } from './geofenceEditor';
import { distanceMeters, eastOf } from './geofenceGeometry';

let map: L.Map;
let editor: GeofenceEditor;
let states: EditorState[];
const last = () => states.at(-1)!;
const click = (lat: number, lng: number) => map.fire('click', { latlng: L.latLng(lat, lng) });
const move = (lat: number, lng: number) => map.fire('mousemove', { latlng: L.latLng(lat, lng) });
const handles = (kind: string) =>
  (map as unknown as { _layers: Record<string, L.Layer> })._layers &&
  Object.values((map as unknown as { _layers: Record<string, L.Layer> })._layers).filter(
    (l): l is L.Marker => l instanceof L.Marker && String((l.options.icon as L.DivIcon)?.options.className).includes(`gf-handle-${kind}`),
  );
const drag = (m: L.Marker, lat: number, lng: number) => {
  m.fire('dragstart');
  m.setLatLng([lat, lng]);
  m.fire('drag');
  m.fire('dragend');
};

beforeEach(() => {
  const el = document.createElement('div');
  Object.defineProperty(el, 'clientWidth', { value: 800 });
  Object.defineProperty(el, 'clientHeight', { value: 600 });
  document.body.appendChild(el);
  map = L.map(el).setView([9.02, 38.75], 14);
  states = [];
  editor = new GeofenceEditor(L, map, (s) => states.push(s));
});

afterEach(() => {
  editor.destroy();
  map.remove();
});

describe('drawing geofences on the map', () => {
  it('a circle: click the centre, move out and click for the radius, then drag to move and resize', () => {
    editor.startCircle();
    expect(last().mode).toBe('circle-center');
    expect(map.getContainer().classList.contains('gf-drawing')).toBe(true);
    expect(map.doubleClickZoom.enabled()).toBe(false);
    click(9.02, 38.75);
    expect(last().mode).toBe('circle-radius');
    const edge = eastOf({ lat: 9.02, lng: 38.75 }, 400);
    move(edge.lat, edge.lng);
    click(edge.lat, edge.lng);
    const s = last();
    expect(s.mode).toBe('edit');
    expect(s.shape?.type).toBe('circle');
    if (s.shape?.type !== 'circle') return;
    expect(s.shape.radius).toBeCloseTo(400, 0);
    expect(map.doubleClickZoom.enabled()).toBe(true);

    const far = eastOf({ lat: 9.02, lng: 38.75 }, 900);
    drag(handles('radius')[0], far.lat, far.lng);
    expect(last().shape?.type === 'circle' && last().shape).toMatchObject({ radius: expect.closeTo(900, 0) });
    drag(handles('center')[0], 9.03, 38.76);
    const moved = last().shape;
    expect(moved?.type === 'circle' && moved.center).toEqual({ lat: 9.03, lng: 38.76 });
    expect(moved?.type === 'circle' && moved.radius).toBeCloseTo(900, 0);
  });

  it('a circle is never smaller than 10 m and the centre can be clicked again with Undo', () => {
    editor.startCircle();
    click(9.02, 38.75);
    editor.undo();
    expect(last().mode).toBe('circle-center');
    click(9.02, 38.75);
    click(9.02, 38.75);
    expect(last().shape?.type === 'circle' && last().shape).toMatchObject({ radius: 10 });
  });

  it('a polygon: click corners, ignore the double-click repeat, close on the first corner', () => {
    editor.startPolygon();
    click(9.0, 38.75);
    click(9.0, 38.76);
    click(9.0, 38.76); // second click of a double-click: no extra corner
    expect(last().points).toBe(2);
    expect(editor.finish()).toBe(false); // needs 3 corners
    click(9.01, 38.76);
    editor.undo();
    expect(last().points).toBe(2);
    click(9.01, 38.76);
    click(9.01, 38.75);
    click(9.0, 38.75); // the first corner closes it
    const s = last();
    expect(s.mode).toBe('edit');
    expect(s.shape?.type === 'polygon' && s.shape.points).toHaveLength(4);
  });

  it('a polygon closes on double-click, and its corners can be moved, added and removed', () => {
    editor.startPolygon();
    click(9.0, 38.75);
    click(9.0, 38.76);
    click(9.01, 38.76);
    map.fire('dblclick', { latlng: L.latLng(9.01, 38.76) });
    expect(last().mode).toBe('edit');
    const pts = () => (last().shape?.type === 'polygon' ? (last().shape as { points: { lat: number; lng: number }[] }).points : []);
    expect(pts()).toHaveLength(3);

    drag(handles('vertex')[2], 9.012, 38.761);
    expect(pts()[2]).toEqual({ lat: 9.012, lng: 38.761 });

    // drag the handle in the middle of the first edge: a new corner between corners 1 and 2
    drag(handles('mid')[0], 8.998, 38.755);
    expect(pts()).toHaveLength(4);
    expect(pts()[1]).toEqual({ lat: 8.998, lng: 38.755 });

    handles('vertex')[1].fire('contextmenu');
    expect(pts()).toHaveLength(3);
    handles('vertex')[0].fire('contextmenu'); // a polygon keeps at least 3 corners
    expect(pts()).toHaveLength(3);
  });

  it('loads a saved shape to reshape it, and cancel clears the map', () => {
    editor.load({ type: 'circle', center: { lat: 9.02, lng: 38.75 }, radius: 250 });
    expect(last()).toMatchObject({ mode: 'edit', shape: { type: 'circle', radius: 250 } });
    expect(handles('radius')).toHaveLength(1);
    const r = handles('radius')[0].getLatLng();
    expect(distanceMeters({ lat: 9.02, lng: 38.75 }, { lat: r.lat, lng: r.lng })).toBeCloseTo(250, 0);
    editor.cancel();
    expect(last()).toEqual({ mode: 'idle', shape: null, points: 0 });
    expect(handles('radius')).toHaveLength(0);
  });

  it('typed centre and radius set the circle', () => {
    editor.setCircle({ lat: 9.1, lng: 38.8 }, 600);
    expect(last().shape).toEqual({ type: 'circle', center: { lat: 9.1, lng: 38.8 }, radius: 600 });
  });
});
