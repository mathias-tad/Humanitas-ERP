import type * as Leaflet from 'leaflet';
import { distanceMeters, eastOf, type GeofenceShape, type LatLng } from './geofenceGeometry';

/**
 * Draws and reshapes one geofence on a Leaflet map.
 *  - Circle: click the centre, then click again (or move and click) to set the radius.
 *    Afterwards drag the centre to move it and the edge handle to resize it.
 *  - Polygon: click each corner; click the first corner, double-click or Finish to close it.
 *    Afterwards drag a corner to move it, drag a small mid-edge handle to add a corner,
 *    and right-click a corner to remove it.
 * Colours come from the theme through CSS classes (index.css: .gf-*).
 */
export type EditorMode = 'idle' | 'circle-center' | 'circle-radius' | 'polygon' | 'edit';
export type EditorState = { mode: EditorMode; shape: GeofenceShape | null; points: number };

const MIN_RADIUS = 10;

export class GeofenceEditor {
  private L: typeof Leaflet;
  private map: Leaflet.Map;
  private onChange: (s: EditorState) => void;
  private group: Leaflet.LayerGroup;
  private mode: EditorMode = 'idle';
  private center: LatLng | null = null;
  private radius = 0;
  private points: LatLng[] = [];
  private cursor: LatLng | null = null;
  private zoomOnDblClick = true;

  constructor(L: typeof Leaflet, map: Leaflet.Map, onChange: (s: EditorState) => void) {
    this.L = L;
    this.map = map;
    this.onChange = onChange;
    this.group = L.layerGroup().addTo(map);
    map.on('click', this.handleClick);
    map.on('mousemove', this.handleMove);
    map.on('dblclick', this.handleDblClick);
  }

  get state(): EditorState {
    return { mode: this.mode, shape: this.shape(), points: this.points.length };
  }

  /** The shape as it stands (null while it is still being drawn). */
  shape(): GeofenceShape | null {
    if (this.mode !== 'edit') return null;
    if (this.center) return { type: 'circle', center: { ...this.center }, radius: this.radius };
    if (this.points.length >= 3) return { type: 'polygon', points: this.points.map((p) => ({ ...p })) };
    return null;
  }

  startCircle() {
    this.reset();
    this.mode = 'circle-center';
    this.beginDrawing();
    this.emit();
  }

  startPolygon() {
    this.reset();
    this.mode = 'polygon';
    this.beginDrawing();
    this.emit();
  }

  /** Puts an existing shape on the map, ready to reshape, and zooms to it. */
  load(shape: GeofenceShape) {
    this.reset();
    if (shape.type === 'circle') {
      this.center = { ...shape.center };
      this.radius = shape.radius;
    } else {
      this.points = shape.points.map((p) => ({ ...p }));
    }
    this.mode = 'edit';
    this.render();
    this.fit();
    this.emit();
  }

  /** Sets the circle from typed values (centre and radius), keeping it editable. */
  setCircle(center: LatLng, radius: number) {
    this.reset();
    this.center = { ...center };
    this.radius = Math.max(MIN_RADIUS, radius);
    this.mode = 'edit';
    this.render();
    this.emit();
  }

  /** Removes the last corner while drawing a polygon. */
  undo() {
    if (this.mode === 'polygon' && this.points.length) {
      this.points.pop();
      this.render();
      this.emit();
    } else if (this.mode === 'circle-radius') {
      this.center = null;
      this.mode = 'circle-center';
      this.render();
      this.emit();
    }
  }

  /** Closes the polygon being drawn (needs 3 corners). */
  finish(): boolean {
    if (this.mode !== 'polygon' || this.points.length < 3) return false;
    this.mode = 'edit';
    this.endDrawing();
    this.render();
    this.emit();
    return true;
  }

  /** Stops drawing and removes the shape from the map. */
  cancel() {
    this.reset();
    this.emit();
  }

  fit() {
    const layers = this.group.getLayers().filter((l) => 'getBounds' in l) as unknown as { getBounds(): Leaflet.LatLngBounds }[];
    if (!layers.length) return;
    try {
      this.map.fitBounds(layers[0].getBounds(), { padding: [40, 40], maxZoom: 17 });
    } catch {
      /* the map has no size yet */
    }
  }

  destroy() {
    this.reset();
    this.map.off('click', this.handleClick);
    this.map.off('mousemove', this.handleMove);
    this.map.off('dblclick', this.handleDblClick);
    this.group.remove();
  }

  // ── internals ────────────────────────────────────────────────────────────
  private emit() {
    this.onChange(this.state);
  }

  private reset() {
    this.endDrawing();
    this.mode = 'idle';
    this.center = null;
    this.radius = 0;
    this.points = [];
    this.cursor = null;
    this.group.clearLayers();
  }

  private beginDrawing() {
    this.map.getContainer().classList.add('gf-drawing');
    this.zoomOnDblClick = this.map.doubleClickZoom.enabled();
    this.map.doubleClickZoom.disable();
  }

  private endDrawing() {
    this.map.getContainer().classList.remove('gf-drawing');
    if (this.zoomOnDblClick) this.map.doubleClickZoom.enable();
  }

  private ll(e: Leaflet.LeafletMouseEvent): LatLng {
    return { lat: e.latlng.lat, lng: e.latlng.lng };
  }

  /** Two clicks on the same spot (the clicks of a double-click) add one corner. */
  private samePlace(a: LatLng, b: LatLng): boolean {
    try {
      return this.map.latLngToContainerPoint(a).distanceTo(this.map.latLngToContainerPoint(b)) < 5;
    } catch {
      return a.lat === b.lat && a.lng === b.lng;
    }
  }

  private handleClick = (e: Leaflet.LeafletMouseEvent) => {
    const p = this.ll(e);
    if (this.mode === 'circle-center') {
      this.center = p;
      this.radius = 0;
      this.mode = 'circle-radius';
    } else if (this.mode === 'circle-radius' && this.center) {
      this.radius = Math.max(MIN_RADIUS, distanceMeters(this.center, p));
      this.mode = 'edit';
      this.endDrawing();
    } else if (this.mode === 'polygon') {
      const last = this.points.at(-1);
      if (last && this.samePlace(last, p)) return;
      if (this.points.length >= 3 && this.samePlace(this.points[0], p)) {
        this.finish();
        return;
      }
      this.points.push(p);
    } else return;
    this.cursor = null;
    this.render();
    this.emit();
  };

  private handleMove = (e: Leaflet.LeafletMouseEvent) => {
    if (this.mode !== 'circle-radius' && this.mode !== 'polygon') return;
    this.cursor = this.ll(e);
    if (this.mode === 'circle-radius' && this.center) this.radius = distanceMeters(this.center, this.cursor);
    this.render();
  };

  private handleDblClick = () => {
    if (this.mode === 'polygon') this.finish();
  };

  private handle(p: LatLng, kind: 'vertex' | 'mid' | 'center' | 'radius' | 'first', draggable: boolean) {
    const size = kind === 'mid' ? 10 : 14;
    return this.L.marker([p.lat, p.lng], {
      draggable,
      keyboard: false,
      bubblingMouseEvents: false,
      icon: this.L.divIcon({ className: `gf-handle gf-handle-${kind}`, iconSize: [size, size] }),
    });
  }

  private render() {
    const L = this.L;
    this.group.clearLayers();
    const editing = this.mode === 'edit';

    if (this.center) {
      const radius = Math.max(this.radius, 1);
      const circle = L.circle([this.center.lat, this.center.lng], {
        radius,
        className: editing ? 'gf-shape gf-shape-edit' : 'gf-shape gf-shape-draft',
        interactive: false,
      }).addTo(this.group);
      const centre = this.handle(this.center, 'center', editing).addTo(this.group);
      if (!editing) return;
      const edge = this.handle(eastOf(this.center, radius), 'radius', true).addTo(this.group);
      centre.on('drag', () => {
        const c = centre.getLatLng();
        this.center = { lat: c.lat, lng: c.lng };
        circle.setLatLng(c);
        edge.setLatLng(eastOf(this.center, this.radius) as Leaflet.LatLngExpression);
      });
      edge.on('drag', () => {
        const at = edge.getLatLng();
        this.radius = Math.max(MIN_RADIUS, distanceMeters(this.center!, { lat: at.lat, lng: at.lng }));
        circle.setRadius(this.radius);
      });
      centre.on('dragend', () => this.emit());
      edge.on('dragend', () => {
        edge.setLatLng(eastOf(this.center!, this.radius) as Leaflet.LatLngExpression);
        this.emit();
      });
      return;
    }

    if (!this.points.length) return;
    const latlngs = this.points.map((p) => [p.lat, p.lng] as [number, number]);
    if (editing) {
      const polygon = L.polygon(latlngs, { className: 'gf-shape gf-shape-edit', interactive: false }).addTo(this.group);
      this.points.forEach((p, i) => {
        const m = this.handle(p, 'vertex', true).addTo(this.group);
        m.on('drag', () => {
          const at = m.getLatLng();
          this.points[i] = { lat: at.lat, lng: at.lng };
          polygon.setLatLngs(this.points.map((q) => [q.lat, q.lng] as [number, number]));
        });
        m.on('dragend', () => {
          this.render();
          this.emit();
        });
        m.on('contextmenu', () => {
          if (this.points.length <= 3) return;
          this.points.splice(i, 1);
          this.render();
          this.emit();
        });
      });
      // Mid-edge handles: drag or click one to add a corner there.
      this.points.forEach((p, i) => {
        const q = this.points[(i + 1) % this.points.length];
        const mid = { lat: (p.lat + q.lat) / 2, lng: (p.lng + q.lng) / 2 };
        const m = this.handle(mid, 'mid', true).addTo(this.group);
        let inserted = false;
        const insert = () => {
          if (inserted) return;
          inserted = true;
          this.points.splice(i + 1, 0, { ...mid });
        };
        m.on('dragstart', insert);
        m.on('drag', () => {
          const at = m.getLatLng();
          this.points[i + 1] = { lat: at.lat, lng: at.lng };
          polygon.setLatLngs(this.points.map((r) => [r.lat, r.lng] as [number, number]));
        });
        m.on('dragend', () => {
          this.render();
          this.emit();
        });
        m.on('click', () => {
          insert();
          this.render();
          this.emit();
        });
      });
      return;
    }

    // Still drawing: the outline so far, a dashed line to the pointer, and the corners.
    const preview = this.cursor ? [...latlngs, [this.cursor.lat, this.cursor.lng] as [number, number]] : latlngs;
    if (this.points.length >= 2 || this.cursor) {
      L.polyline(preview, { className: 'gf-shape gf-shape-draft', interactive: false }).addTo(this.group);
    }
    if (this.points.length >= 2 && this.cursor) {
      L.polyline([preview.at(-1)!, latlngs[0]], { className: 'gf-shape gf-shape-closing', interactive: false }).addTo(this.group);
    }
    this.points.forEach((p, i) => {
      const closing = i === 0 && this.points.length >= 3;
      const m = this.handle(p, closing ? 'first' : 'vertex', false).addTo(this.group);
      if (closing) {
        m.bindTooltip('Click to close the shape', { direction: 'top' });
        m.on('click', () => this.finish());
      }
    });
  }
}
