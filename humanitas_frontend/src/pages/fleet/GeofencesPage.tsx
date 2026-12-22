import { useCallback, useEffect, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PageHeader } from "@/components/design-system/PageHeader";
import { LoadMore } from "@/components/platform/InfiniteList";
import { useGeofences, useCreateGeofence, useUpdateGeofence, type Geofence } from "@/hooks/useFleet";
import { GeofenceEditor, type EditorState } from "@/lib/geofenceEditor";
import {
  describeShape,
  formatDistance,
  geofenceToShape,
  shapeProblem,
  shapeToPayload,
  type GeofenceShape,
} from "@/lib/geofenceGeometry";
import { toast } from "sonner";
import { MapPin, Plus, Circle, Pentagon, Loader2, Undo2, Check, X, PenLine, LocateFixed } from "lucide-react";

const EMPTY_FORM = { name: "", speed_limit: "", is_active: true };
const IDLE: EditorState = { mode: "idle", shape: null, points: 0 };

/** What to do next, shown over the map while drawing. */
function drawingHint(s: EditorState): string | null {
  switch (s.mode) {
    case "circle-center":
      return "Click the centre of the circle.";
    case "circle-radius":
      return "Move out and click to set the radius.";
    case "polygon":
      return s.points < 3
        ? `Click each corner of the area (${s.points} of at least 3).`
        : "Click the first corner, double-click or press Finish to close the shape.";
    case "edit":
      return s.shape?.type === "circle"
        ? "Drag the centre to move the circle, the edge handle to resize it."
        : "Drag a corner to move it, a small edge handle to add one; right-click a corner to remove it.";
    default:
      return null;
  }
}

export default function GeofencesPage() {
  const { hasPermission } = useAuth();
  const canCreate = hasPermission("create_geofences");
  const canEdit = hasPermission("edit_geofences");
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<Leaflet.Map | null>(null);
  const editorRef = useRef<GeofenceEditor | null>(null);
  const layersRef = useRef<Leaflet.Layer[]>([]);
  const LRef = useRef<typeof import("leaflet") | null>(null);
  const [leafletReady, setLeafletReady] = useState(false);
  const [editor, setEditor] = useState<EditorState>(IDLE);
  /** The geofence whose shape is being changed, or null when drawing a new one. */
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [circleInput, setCircleInput] = useState({ lat: "", lng: "", radius: "" });
  /** Set while the circle is changed from the typed fields, so they are not rewritten as the person types. */
  const typedCircle = useRef(false);

  // A paged list: the fences are the loaded rows, not the query's page data.
  const { rows: geofences, total, isLoading, isError, hasNextPage, isFetchingNextPage, fetchNextPage, dataUpdatedAt } = useGeofences();
  const createMut = useCreateGeofence();
  const updateMut = useUpdateGeofence();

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

  // Initialize map and the shape editor
  useEffect(() => {
    if (!leafletReady || !mapRef.current || mapInstance.current) return;
    const L = LRef.current!;
    const map = L.map(mapRef.current).setView([9.02, 38.75], 12);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a>',
      maxZoom: 19,
    }).addTo(map);
    mapInstance.current = map;
    editorRef.current = new GeofenceEditor(L, map, setEditor);
    return () => {
      editorRef.current?.destroy();
      editorRef.current = null;
      map.remove();
      mapInstance.current = null;
    };
  }, [leafletReady]);

  // Render the saved geofences (the one being reshaped is drawn by the editor instead)
  useEffect(() => {
    if (!mapInstance.current || !LRef.current) return;
    const L = LRef.current;
    const map = mapInstance.current;
    for (const layer of layersRef.current) layer.remove();
    layersRef.current = [];

    for (const gf of geofences) {
      if (gf.id === editingId) continue;
      const shape = geofenceToShape(gf);
      if (!shape) continue;
      const className = `gf-fence${gf.is_active === false ? " gf-fence-inactive" : ""}${gf.id === selectedId ? " gf-fence-selected" : ""}`;
      const layer =
        shape.type === "circle"
          ? L.circle([shape.center.lat, shape.center.lng], { radius: shape.radius, className })
          : L.polygon(shape.points.map((p) => [p.lat, p.lng] as [number, number]), { className });
      const tip = document.createElement("div");
      const title = document.createElement("b");
      title.textContent = gf.name;
      tip.append(title, document.createElement("br"), describeShape(shape));
      layer.bindPopup(tip);
      layer.on("click", () => setSelectedId(gf.id));
      layer.addTo(map);
      layersRef.current.push(layer);
    }
    // Redraw when new pages arrive, not on every render (the rows array is rebuilt each render).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataUpdatedAt, geofences.length, leafletReady, editingId, selectedId]);

  // Keep the typed circle fields in step with the circle on the map.
  useEffect(() => {
    const s = editor.shape;
    if (typedCircle.current) {
      typedCircle.current = false;
      return;
    }
    if (s?.type === "circle") {
      setCircleInput({ lat: s.center.lat.toFixed(6), lng: s.center.lng.toFixed(6), radius: String(Math.round(s.radius)) });
    }
  }, [editor.shape]);

  const drawing = editor.mode === "circle-center" || editor.mode === "circle-radius" || editor.mode === "polygon";

  const stop = useCallback(() => {
    editorRef.current?.cancel();
    setEditingId(null);
    setCreateOpen(false);
  }, []);

  // Keyboard while drawing: Esc cancels, Enter closes the polygon, Backspace / Ctrl+Z removes the last corner.
  useEffect(() => {
    if (!drawing) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (e.key === "Escape") stop();
      else if (e.key === "Enter") editorRef.current?.finish();
      else if (e.key === "Backspace" || (e.key.toLowerCase() === "z" && (e.ctrlKey || e.metaKey))) {
        e.preventDefault();
        editorRef.current?.undo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawing, stop]);

  const startDrawing = (type: "circle" | "polygon") => {
    setEditingId(null);
    setSelectedId(null);
    if (type === "circle") editorRef.current?.startCircle();
    else editorRef.current?.startPolygon();
  };

  const editShape = (gf: Geofence) => {
    const shape = geofenceToShape(gf);
    if (!shape) {
      toast.error("This geofence has no shape yet: draw it again.");
      return;
    }
    setSelectedId(gf.id);
    setEditingId(gf.id);
    editorRef.current?.load(shape);
  };

  const locateMe = () => {
    if (!navigator.geolocation) {
      toast.error("This browser cannot tell your location.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => mapInstance.current?.setView([pos.coords.latitude, pos.coords.longitude], 16, { animate: true }),
      () => toast.error("Your location is not available. Allow location for this site and try again."),
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };

  const focus = (gf: Geofence) => {
    setSelectedId(gf.id);
    const shape = geofenceToShape(gf);
    const map = mapInstance.current;
    const L = LRef.current;
    if (!shape || !map || !L) return;
    if (shape.type === "circle") {
      map.fitBounds(L.latLng(shape.center.lat, shape.center.lng).toBounds(shape.radius * 2.4), { animate: true, maxZoom: 17 });
    } else {
      map.fitBounds(L.latLngBounds(shape.points.map((p) => [p.lat, p.lng] as [number, number])), { padding: [40, 40], animate: true, maxZoom: 17 });
    }
  };

  const applyCircleInput = (next: typeof circleInput) => {
    setCircleInput(next);
    const lat = Number(next.lat);
    const lng = Number(next.lng);
    const radius = Number(next.radius);
    if (next.lat && next.lng && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && radius > 0) {
      typedCircle.current = true;
      editorRef.current?.setCircle({ lat, lng }, radius);
    }
  };

  const shape: GeofenceShape | null = editor.shape;
  const problem = shapeProblem(shape);

  const saveShape = () => {
    if (!editingId || !shape || problem) return;
    updateMut.mutate(
      { id: editingId, data: shapeToPayload(shape) },
      {
        onSuccess: () => {
          toast.success("Shape saved");
          stop();
        },
        onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Could not save the shape"),
      },
    );
  };

  const handleCreate = () => {
    if (!form.name.trim()) {
      toast.error("Name is required");
      return;
    }
    if (!shape || problem) {
      toast.error(problem ?? "Draw the geofence on the map first.");
      return;
    }
    const spd = parseFloat(form.speed_limit);
    createMut.mutate(
      {
        name: form.name.trim(),
        is_active: form.is_active,
        ...shapeToPayload(shape),
        ...(!isNaN(spd) && spd > 0 ? { speed_limit: spd } : {}),
      },
      {
        onSuccess: () => {
          toast.success("Geofence created");
          setForm(EMPTY_FORM);
          stop();
        },
        onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Failed to create geofence"),
      },
    );
  };

  const fenceList: Geofence[] = geofences;
  const hint = drawingHint(editor);
  const editingName = editingId ? fenceList.find((g) => g.id === editingId)?.name : null;

  return (
    <div className="flex h-[calc(100vh-4rem)]">
      {/* Left list panel */}
      <div className="w-80 border-r border-border flex flex-col bg-background">
        <div className="p-3 border-b border-border">
          <PageHeader
            title="Geofences"
            description="Virtual geographic boundaries"
            actions={
              canCreate ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button size="sm" title="Draw a new geofence on the map" disabled={!leafletReady}>
                      <Plus className="mr-1 h-4 w-4" /> Add
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => startDrawing("circle")}>
                      <Circle className="mr-2 h-4 w-4" /> Draw a circle
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => startDrawing("polygon")}>
                      <Pentagon className="mr-2 h-4 w-4" /> Draw a polygon
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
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
              {canCreate && <p className="text-xs mt-1">Use Add to draw one on the map.</p>}
            </div>
          ) : (
            fenceList.map((gf) => {
              const gfType = gf.type ?? "circle";
              const assignedCount = (gf.assigned_vehicles ?? []).length;
              const fenceShape = geofenceToShape(gf);
              const selected = gf.id === selectedId;

              return (
                <div
                  key={gf.id}
                  className={`border-b border-border/50 transition-colors ${selected ? "bg-surface-2" : "hover:bg-surface-2"}`}
                >
                  <button className="w-full text-left px-3 py-2.5" onClick={() => focus(gf)}>
                    <div className="flex items-center gap-2">
                      {gfType === "circle" ? (
                        <Circle className="h-4 w-4 text-primary shrink-0" />
                      ) : (
                        <Pentagon className="h-4 w-4 text-primary shrink-0" />
                      )}
                      <span className="text-sm font-medium truncate">{gf.name}</span>
                    </div>
                    <div className="flex items-center gap-1 mt-1 pl-6">
                      <Badge variant="outline" className="text-[10px]">
                        {fenceShape?.type === "circle" ? formatDistance(fenceShape.radius) : gfType}
                      </Badge>
                      {gf.is_active && (
                        <Badge variant="outline" className="text-[10px] text-success-foreground">Active</Badge>
                      )}
                      {!fenceShape && (
                        <Badge variant="outline" className="text-[10px] text-warning-foreground">No shape</Badge>
                      )}
                      <span className="text-[10px] text-muted-foreground ml-auto">{assignedCount} vehicles</span>
                    </div>
                  </button>
                  {selected && canEdit && editingId !== gf.id && (
                    <div className="px-3 pb-2 pl-9">
                      <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => editShape(gf)} disabled={!leafletReady}>
                        <PenLine className="mr-1 h-3 w-3" /> Edit shape
                      </Button>
                    </div>
                  )}
                </div>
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

        {leafletReady && (
          <div className="absolute top-3 right-3 z-10 flex flex-col items-end gap-2 max-w-[min(26rem,calc(100%-5rem))]">
            {editor.mode === "idle" ? (
              <div className="flex gap-1 rounded-lg border border-border bg-card/95 p-1 shadow-md">
                {canCreate && (
                  <>
                    <Button size="sm" variant="ghost" onClick={() => startDrawing("circle")} title="Draw a circle geofence">
                      <Circle className="mr-1 h-4 w-4" /> Circle
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => startDrawing("polygon")} title="Draw a polygon geofence">
                      <Pentagon className="mr-1 h-4 w-4" /> Polygon
                    </Button>
                  </>
                )}
                <Button size="sm" variant="ghost" onClick={locateMe} title="Go to my location" aria-label="Go to my location">
                  <LocateFixed className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <div className="rounded-lg border border-border bg-card/95 p-3 shadow-md space-y-2 w-full" role="region" aria-label="Geofence drawing">
                <div className="text-sm font-medium">
                  {editingName ? `Reshaping ${editingName}` : editor.mode === "edit" ? "New geofence" : "Drawing a geofence"}
                </div>
                {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
                {shape && <p className="text-xs">{describeShape(shape)}</p>}
                {editor.mode === "edit" && problem && <p className="text-xs text-destructive">{problem}</p>}
                <div className="flex flex-wrap gap-1.5 justify-end">
                  {(editor.mode === "polygon" || editor.mode === "circle-radius") && (
                    <Button size="sm" variant="outline" onClick={() => editorRef.current?.undo()} disabled={editor.mode === "polygon" && !editor.points}>
                      <Undo2 className="mr-1 h-3.5 w-3.5" /> Undo
                    </Button>
                  )}
                  {editor.mode === "polygon" && (
                    <Button size="sm" onClick={() => editorRef.current?.finish()} disabled={editor.points < 3}>
                      <Check className="mr-1 h-3.5 w-3.5" /> Finish
                    </Button>
                  )}
                  {editor.mode === "edit" && !editingId && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => startDrawing(shape?.type === "polygon" ? "polygon" : "circle")}
                      >
                        Redraw
                      </Button>
                      <Button size="sm" onClick={() => setCreateOpen(true)} disabled={!!problem}>
                        <Check className="mr-1 h-3.5 w-3.5" /> Save geofence
                      </Button>
                    </>
                  )}
                  {editor.mode === "edit" && editingId && (
                    <Button size="sm" onClick={saveShape} disabled={!!problem || updateMut.isPending}>
                      {updateMut.isPending ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Check className="mr-1 h-3.5 w-3.5" />}
                      Save shape
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" onClick={stop}>
                    <X className="mr-1 h-3.5 w-3.5" /> Cancel
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Details of a newly drawn geofence */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Geofence</DialogTitle>
            <DialogDescription>
              {shape ? `${describeShape(shape)}.` : "Draw the geofence on the map first."} Vehicles entering and leaving it are reported.
            </DialogDescription>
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
                autoFocus
              />
            </div>
            {shape?.type === "circle" && (
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <Label htmlFor="gf-lat" className="text-xs">Latitude</Label>
                  <Input
                    id="gf-lat"
                    inputMode="decimal"
                    value={circleInput.lat}
                    onChange={(e) => applyCircleInput({ ...circleInput, lat: e.target.value })}
                    className="text-sm mt-1"
                  />
                </div>
                <div>
                  <Label htmlFor="gf-lng" className="text-xs">Longitude</Label>
                  <Input
                    id="gf-lng"
                    inputMode="decimal"
                    value={circleInput.lng}
                    onChange={(e) => applyCircleInput({ ...circleInput, lng: e.target.value })}
                    className="text-sm mt-1"
                  />
                </div>
                <div>
                  <Label htmlFor="gf-radius" className="text-xs">Radius (m)</Label>
                  <Input
                    id="gf-radius"
                    inputMode="numeric"
                    value={circleInput.radius}
                    onChange={(e) => applyCircleInput({ ...circleInput, radius: e.target.value })}
                    className="text-sm mt-1"
                  />
                </div>
              </div>
            )}
            {problem && <p className="text-xs text-destructive">{problem}</p>}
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
            <Button variant="outline" size="sm" onClick={() => setCreateOpen(false)} title="Back to the map to change the shape">
              Back to map
            </Button>
            <Button size="sm" onClick={handleCreate} disabled={createMut.isPending || !form.name.trim() || !!problem}>
              {createMut.isPending && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}
              Create
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
