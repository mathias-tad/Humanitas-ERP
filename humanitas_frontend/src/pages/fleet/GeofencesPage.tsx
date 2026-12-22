import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { PageHeader } from "@/components/design-system/PageHeader";
import { LoadMore } from "@/components/platform/InfiniteList";
import { useGeofences, useCreateGeofence, type Geofence } from "@/hooks/useFleet";
import { toast } from "sonner";
import {
  MapPin,
  Plus,
  Circle,
  Pentagon,
  Loader2,
} from "lucide-react";

/** Extract center lat/lng from the geometry JSON stored on a geofence. */
function getCircleCenter(gf: Geofence): [number, number] | null {
  const geo = (gf as any).geometry;
  if (!geo) return null;
  // GeoJSON Point: { type: "Point", coordinates: [lng, lat] }
  if (geo.type === "Point" && Array.isArray(geo.coordinates)) {
    return [geo.coordinates[1], geo.coordinates[0]];
  }
  // Simple {lat, lng}
  if (typeof geo.lat === "number" && typeof geo.lng === "number") {
    return [geo.lat, geo.lng];
  }
  return null;
}

/** Extract polygon coords from geometry. Returns array of [lat, lng] pairs. */
function getPolygonCoords(gf: Geofence): [number, number][] | null {
  const geo = (gf as any).geometry;
  if (!geo) return null;
  // GeoJSON Polygon: { type: "Polygon", coordinates: [[[lng, lat], ...]] }
  if (geo.type === "Polygon" && Array.isArray(geo.coordinates) && geo.coordinates[0]) {
    return (geo.coordinates[0] as [number, number][]).map(([lng, lat]) => [lat, lng]);
  }
  // Array of [lat, lng] pairs
  if (Array.isArray(geo) && geo.length > 0 && Array.isArray(geo[0])) {
    return geo as [number, number][];
  }
  return null;
}

export default function GeofencesPage() {
  const { hasPermission } = useAuth();
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<L.Map | null>(null);
  const layersRef = useRef<L.Layer[]>([]);
  const LRef = useRef<typeof import("leaflet") | null>(null);
  const [leafletReady, setLeafletReady] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    name: "",
    type: "circle" as "circle" | "polygon",
    center_lat: "",
    center_lng: "",
    radius_meters: "500",
    speed_limit: "",
    is_active: true,
  });

  // A paged list: the fences are the loaded rows, not the query's page data.
  const { rows: geofences, total, isLoading, isError, hasNextPage, isFetchingNextPage, fetchNextPage, dataUpdatedAt } = useGeofences();
  const createMut = useCreateGeofence();

  // Dynamic import of leaflet
  useEffect(() => {
    let cancelled = false;
    import("leaflet").then((mod) => {
      if (cancelled) return;
      if (!document.querySelector('link[href*="leaflet.css"]')) {
        const link = document.createElement("link");
        link.rel = "stylesheet";
        link.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
        document.head.appendChild(link);
      }
      LRef.current = mod;
      setLeafletReady(true);
    });
    return () => { cancelled = true; };
  }, []);

  // Initialize map
  useEffect(() => {
    if (!leafletReady || !mapRef.current || mapInstance.current) return;
    const L = LRef.current!;
    const map = L.map(mapRef.current).setView([9.02, 38.75], 12);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a>',
      maxZoom: 19,
    }).addTo(map);
    mapInstance.current = map;
    return () => {
      map.remove();
      mapInstance.current = null;
    };
  }, [leafletReady]);

  // Render geofences on map
  useEffect(() => {
    if (!mapInstance.current || !LRef.current) return;
    const L = LRef.current;
    const map = mapInstance.current;

    // Remove old layers
    for (const layer of layersRef.current) {
      layer.remove();
    }
    layersRef.current = [];

    const fences: Geofence[] = geofences;
    for (const gf of fences) {
      const gfType = (gf as any).type ?? (gf as any).shape;
      // NUMERIC columns arrive as text.
      const radiusMeters = Number((gf as any).radius_meters ?? (gf as any).radius_m) || 0;

      if (gfType === "circle") {
        const center = getCircleCenter(gf);
        if (center && radiusMeters) {
          const circle = L.circle(center, {
            radius: radiusMeters,
            color: "#3b82f6",
            fillColor: "#3b82f6",
            fillOpacity: 0.15,
            weight: 2,
          }).addTo(map);
          circle.bindPopup(`<b>${gf.name}</b><br/>Radius: ${radiusMeters}m`);
          layersRef.current.push(circle);
        }
      } else if (gfType === "polygon") {
        const coords = getPolygonCoords(gf);
        if (coords && coords.length > 0) {
          const polygon = L.polygon(coords, {
            color: "#8b5cf6",
            fillColor: "#8b5cf6",
            fillOpacity: 0.15,
            weight: 2,
          }).addTo(map);
          polygon.bindPopup(`<b>${gf.name}</b>`);
          layersRef.current.push(polygon);
        }
      }
    }
    // Redraw when new pages arrive, not on every render (the rows array is rebuilt each render).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataUpdatedAt, geofences.length, leafletReady]);

  const handleCreate = () => {
    if (!form.name.trim()) {
      toast.error("Name is required");
      return;
    }

    const payload: any = {
      name: form.name,
      type: form.type,
      is_active: form.is_active,
    };

    if (form.type === "circle") {
      const lat = parseFloat(form.center_lat);
      const lng = parseFloat(form.center_lng);
      if (!isNaN(lat) && !isNaN(lng)) {
        payload.geometry = { type: "Point", coordinates: [lng, lat] };
      }
      const r = parseFloat(form.radius_meters);
      if (!isNaN(r) && r > 0) {
        payload.radius_meters = r;
      }
    }

    const spd = parseFloat(form.speed_limit);
    if (!isNaN(spd) && spd > 0) {
      payload.speed_limit = spd;
    }

    createMut.mutate(payload, {
      onSuccess: () => {
        toast.success("Geofence created");
        setCreateOpen(false);
        setForm({
          name: "",
          type: "circle",
          center_lat: "",
          center_lng: "",
          radius_meters: "500",
          speed_limit: "",
          is_active: true,
        });
      },
      onError: () => toast.error("Failed to create geofence"),
    });
  };

  const fenceList: Geofence[] = geofences;

  return (
    <div className="flex h-[calc(100vh-4rem)]">
      {/* Left list panel */}
      <div className="w-80 border-r border-border flex flex-col bg-background">
        <div className="p-3 border-b border-border">
          <PageHeader
            title="Geofences"
            description="Virtual geographic boundaries"
            actions={
              hasPermission("create_geofences") ? (
                <Button size="sm" onClick={() => setCreateOpen(true)} title="Add a new geofence">
                  <Plus className="mr-1 h-4 w-4" /> Add
                </Button>
              ) : undefined
            }
          />
        </div>

        <div className="flex-1 overflow-y-auto">
          {isLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : isError ? (
            <p className="text-sm text-destructive py-8 text-center">Failed to load geofences.</p>
          ) : !fenceList.length ? (
            <div className="text-center py-12 text-muted-foreground">
              <MapPin className="h-8 w-8 mx-auto mb-2 opacity-40" />
              <p className="text-sm">No geofences defined</p>
            </div>
          ) : (
            fenceList.map((gf) => {
              const gfType = (gf as any).type ?? (gf as any).shape ?? "circle";
              const assignedCount = ((gf as any).assigned_vehicles ?? (gf as any).vehicle_ids ?? []).length;
              const center = getCircleCenter(gf);

              return (
                <button
                  key={gf.id}
                  className="w-full text-left px-3 py-2.5 border-b border-border/50 hover:bg-surface-2 transition-colors"
                  onClick={() => {
                    if (mapInstance.current && center) {
                      mapInstance.current.setView(center, 15, { animate: true });
                    }
                  }}
                >
                  <div className="flex items-center gap-2">
                    {gfType === "circle" ? (
                      <Circle className="h-4 w-4 text-primary shrink-0" />
                    ) : (
                      <Pentagon className="h-4 w-4 text-primary shrink-0" />
                    )}
                    <span className="text-sm font-medium truncate">{gf.name}</span>
                  </div>
                  <div className="flex items-center gap-1 mt-1 pl-6">
                    <Badge variant="outline" className="text-[10px]">{gfType}</Badge>
                    {((gf as any).is_active ?? gf.is_active) && (
                      <Badge variant="outline" className="text-[10px] text-success-foreground">Active</Badge>
                    )}
                    <span className="text-[10px] text-muted-foreground ml-auto">
                      {assignedCount} vehicles
                    </span>
                  </div>
                </button>
              );
            })
          )}
          {!isLoading && !isError && (
            <LoadMore
              hasNextPage={hasNextPage}
              isFetchingNextPage={isFetchingNextPage}
              fetchNextPage={fetchNextPage}
              loaded={fenceList.length}
              total={total}
              noun="geofences"
            />
          )}
        </div>
      </div>

      {/* Map */}
      <div className="flex-1 relative">
        <div ref={mapRef} className="absolute inset-0" />
        {(!leafletReady || isLoading) && (
          <div className="absolute inset-0 flex items-center justify-center bg-background/50 z-10">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          </div>
        )}
      </div>

      {/* Create dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Geofence</DialogTitle>
            <DialogDescription>Define a virtual boundary to monitor vehicle entry and exit.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label htmlFor="gf-name" className="text-sm">Name</Label>
              <Input
                id="gf-name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Warehouse Zone"
                className="text-sm mt-1"
              />
            </div>
            <div>
              <Label className="text-sm">Type</Label>
              <div className="flex gap-2 mt-1">
                <Button
                  size="sm"
                  variant={form.type === "circle" ? "default" : "outline"}
                  onClick={() => setForm({ ...form, type: "circle" })}
                >
                  <Circle className="mr-1 h-3 w-3" /> Circle
                </Button>
                <Button
                  size="sm"
                  variant={form.type === "polygon" ? "default" : "outline"}
                  onClick={() => setForm({ ...form, type: "polygon" })}
                >
                  <Pentagon className="mr-1 h-3 w-3" /> Polygon
                </Button>
              </div>
            </div>
            {form.type === "circle" && (
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <Label htmlFor="gf-lat" className="text-xs">Latitude</Label>
                  <Input
                    id="gf-lat"
                    value={form.center_lat}
                    onChange={(e) => setForm({ ...form, center_lat: e.target.value })}
                    placeholder="9.02"
                    className="text-sm mt-1"
                  />
                </div>
                <div>
                  <Label htmlFor="gf-lng" className="text-xs">Longitude</Label>
                  <Input
                    id="gf-lng"
                    value={form.center_lng}
                    onChange={(e) => setForm({ ...form, center_lng: e.target.value })}
                    placeholder="38.75"
                    className="text-sm mt-1"
                  />
                </div>
                <div>
                  <Label htmlFor="gf-radius" className="text-xs">Radius (m)</Label>
                  <Input
                    id="gf-radius"
                    value={form.radius_meters}
                    onChange={(e) => setForm({ ...form, radius_meters: e.target.value })}
                    placeholder="500"
                    className="text-sm mt-1"
                  />
                </div>
              </div>
            )}
            {form.type === "polygon" && (
              <p className="text-xs text-muted-foreground">
                Polygon drawing on the map is coming soon. For now, geofences can be created via the API.
              </p>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="gf-speed" className="text-xs">Speed Limit (km/h)</Label>
                <Input
                  id="gf-speed"
                  type="number"
                  min={0}
                  value={form.speed_limit}
                  onChange={(e) => setForm({ ...form, speed_limit: e.target.value })}
                  placeholder="Optional"
                  className="text-sm mt-1"
                />
              </div>
              <div className="flex items-end pb-1">
                <label className="flex items-center gap-1.5 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.is_active}
                    onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                    className="rounded"
                  />
                  Active
                </label>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button
              size="sm"
              onClick={handleCreate}
              disabled={createMut.isPending || !form.name.trim()}
            >
              {createMut.isPending && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}
              Create
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
