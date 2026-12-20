import { useEffect, useRef, useState, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useLiveMap, useFleetSocket, type VehiclePosition } from "@/hooks/useFleet";
import {
  ChevronLeft,
  ChevronRight,
  Search,
  Loader2,
  Maximize2,
} from "lucide-react";

const STATUS_COLORS: Record<string, string> = {
  moving: "#22c55e",
  idle: "#eab308",
  parked: "#3b82f6",
  offline: "#9ca3af",
};

const STATUS_DOT: Record<string, string> = {
  moving: "bg-success",
  idle: "bg-warning",
  parked: "bg-primary/100",
  offline: "bg-muted-foreground",
};

export default function LiveMapPage() {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<L.Map | null>(null);
  const markersRef = useRef<Map<string, L.CircleMarker>>(new Map());
  const [panelOpen, setPanelOpen] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [leafletReady, setLeafletReady] = useState(false);
  const LRef = useRef<typeof import("leaflet") | null>(null);

  const { data: positions, isLoading } = useLiveMap();
  const fleetSocket = useFleetSocket();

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
      markersRef.current.clear();
    };
  }, [leafletReady]);

  // Update markers when positions change
  useEffect(() => {
    if (!mapInstance.current || !LRef.current || !positions) return;
    const L = LRef.current;
    const map = mapInstance.current;
    const existing = markersRef.current;
    const currentIds = new Set(positions.map((v) => v.vehicle_id));

    // Remove stale markers
    for (const [id, marker] of existing) {
      if (!currentIds.has(id)) {
        marker.remove();
        existing.delete(id);
      }
    }

    // Add/update markers
    for (const v of positions) {
      const color = STATUS_COLORS[v.motion_status] || STATUS_COLORS.offline;
      const existingMarker = existing.get(v.vehicle_id);
      if (existingMarker) {
        existingMarker.setLatLng([v.lat, v.lng]);
        existingMarker.setStyle({ fillColor: color, color });
      } else {
        const marker = L.circleMarker([v.lat, v.lng], {
          radius: 7,
          fillColor: color,
          color,
          weight: 2,
          opacity: 1,
          fillOpacity: 0.8,
        }).addTo(map);
        marker.bindPopup(
          `<div class="text-xs space-y-1">
            <div class="font-bold">${v.plate}</div>
            <div>Speed: ${v.speed} km/h</div>
            ${v.address ? `<div>${v.address}</div>` : ""}
            <div>Last: ${new Date(v.last_contact).toLocaleString()}</div>
            <div>Ignition: ${v.ignition ? "ON" : "OFF"}</div>
            ${v.fuel_level != null ? `<div>Fuel: ${v.fuel_level}%</div>` : ""}
            ${v.battery_pct != null ? `<div>Battery: ${v.battery_pct}%</div>` : ""}
            ${v.driver_name ? `<div>Driver: ${v.driver_name}</div>` : ""}
          </div>`
        );
        existing.set(v.vehicle_id, marker);
      }
    }
  }, [positions, leafletReady]);

  // Handle WebSocket position updates (correct event name: vehicle_position)
  useEffect(() => {
    const sock = fleetSocket.socket.current;
    if (!sock) return;
    const handler = (data: VehiclePosition) => {
      if (!mapInstance.current || !LRef.current) return;
      const Leaf = LRef.current;
      const color = STATUS_COLORS[data.motion_status] || STATUS_COLORS.offline;
      const existingMarker = markersRef.current.get(data.vehicle_id);
      if (existingMarker) {
        existingMarker.setLatLng([data.lat, data.lng]);
        existingMarker.setStyle({ fillColor: color, color });
      } else {
        const marker = Leaf.circleMarker([data.lat, data.lng], {
          radius: 7,
          fillColor: color,
          color,
          weight: 2,
          opacity: 1,
          fillOpacity: 0.8,
        }).addTo(mapInstance.current);
        markersRef.current.set(data.vehicle_id, marker);
      }
    };
    sock.on("vehicle_position", handler);
    return () => { sock.off("vehicle_position", handler); };
  }, [fleetSocket.socket]);

  const panTo = useCallback((lat: number, lng: number) => {
    mapInstance.current?.setView([lat, lng], 16, { animate: true });
  }, []);

  const posArray = positions ?? [];
  const filtered = posArray.filter((v) => {
    if (statusFilter !== "all" && v.motion_status !== statusFilter) return false;
    if (search) {
      const q = search.toLowerCase();
      return (
        v.plate.toLowerCase().includes(q) ||
        (v.driver_name?.toLowerCase().includes(q) ?? false)
      );
    }
    return true;
  });

  const selectedVehicle = selectedId ? posArray.find((v) => v.vehicle_id === selectedId) : null;

  return (
    <div className="relative h-[calc(100vh-4rem)] flex">
      {/* Side panel */}
      <div
        className={`flex flex-col border-r border-border bg-background transition-all duration-200 ${
          panelOpen ? "w-72" : "w-0 overflow-hidden"
        }`}
      >
        <div className="p-3 border-b border-border space-y-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search plate, driver..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 h-8 text-sm"
            />
          </div>
          <div className="flex flex-wrap gap-1">
            {(["all", "moving", "idle", "parked", "offline"] as const).map((s) => (
              <Button
                key={s}
                size="sm"
                variant={statusFilter === s ? "default" : "outline"}
                onClick={() => setStatusFilter(s)}
                className="text-xs h-6 px-2"
              >
                {s === "all" ? "All" : s.charAt(0).toUpperCase() + s.slice(1)}
              </Button>
            ))}
          </div>
        </div>
        <div className="flex-1 overflow-y-auto">
          {filtered.map((v) => (
            <button
              key={v.vehicle_id}
              onClick={() => {
                setSelectedId(v.vehicle_id);
                panTo(v.lat, v.lng);
              }}
              className={`w-full text-left px-3 py-2 border-b border-border/50 hover:bg-surface-2 transition-colors ${
                selectedId === v.vehicle_id ? "bg-surface-2" : ""
              }`}
            >
              <div className="flex items-center gap-2">
                <span className={`h-2 w-2 rounded-full shrink-0 ${STATUS_DOT[v.motion_status] || "bg-muted-foreground"}`} />
                <span className="text-sm font-medium truncate">{v.plate}</span>
                <Badge variant="outline" className="text-[10px] ml-auto">{v.speed} km/h</Badge>
              </div>
              {v.driver_name && (
                <p className="text-xs text-muted-foreground mt-0.5 pl-4 truncate">{v.driver_name}</p>
              )}
            </button>
          ))}
          {!filtered.length && !isLoading && (
            <p className="text-xs text-muted-foreground text-center py-6">No vehicles match</p>
          )}
        </div>

        {/* Selected vehicle detail panel */}
        {selectedVehicle && (
          <div className="border-t border-border p-3 space-y-1.5 bg-muted/30">
            <p className="text-xs font-semibold">{selectedVehicle.plate}</p>
            <div className="text-xs space-y-0.5">
              <div className="flex justify-between"><span className="text-muted-foreground">Speed</span><span>{selectedVehicle.speed} km/h</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Ignition</span><span>{selectedVehicle.ignition ? "ON" : "OFF"}</span></div>
              {selectedVehicle.driver_name && <div className="flex justify-between"><span className="text-muted-foreground">Driver</span><span className="truncate max-w-[120px]">{selectedVehicle.driver_name}</span></div>}
              {selectedVehicle.address && <div className="flex justify-between"><span className="text-muted-foreground">Address</span><span className="truncate max-w-[120px] text-right">{selectedVehicle.address}</span></div>}
              {selectedVehicle.fuel_level != null && <div className="flex justify-between"><span className="text-muted-foreground">Fuel</span><span>{selectedVehicle.fuel_level}%</span></div>}
              {selectedVehicle.battery_pct != null && <div className="flex justify-between"><span className="text-muted-foreground">Battery</span><span>{selectedVehicle.battery_pct}%</span></div>}
            </div>
          </div>
        )}
      </div>

      {/* Map */}
      <div className="flex-1 relative">
        <div ref={mapRef} className="absolute inset-0" />
        {(isLoading || !leafletReady) && (
          <div className="absolute inset-0 flex items-center justify-center bg-background/50 z-10">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          </div>
        )}
        <Button
          size="sm"
          variant="outline"
          onClick={() => setPanelOpen(!panelOpen)}
          className="absolute top-3 left-3 z-[1000] h-8 w-8 p-0"
          aria-label={panelOpen ? "Collapse vehicle panel" : "Expand vehicle panel"}
        >
          {panelOpen ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            if (mapInstance.current && posArray.length) {
              const Leaf = LRef.current!;
              const bounds = Leaf.latLngBounds(posArray.map((v) => [v.lat, v.lng] as [number, number]));
              mapInstance.current.fitBounds(bounds, { padding: [40, 40] });
            }
          }}
          className="absolute top-3 right-3 z-[1000] h-8 w-8 p-0"
          aria-label="Fit all vehicles on map"
          title="Fit all vehicles on map"
        >
          <Maximize2 className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

// Leaflet type declaration for dynamic import
declare const L: typeof import("leaflet");
