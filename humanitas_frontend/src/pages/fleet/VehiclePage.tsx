import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { DateInput } from '@/components/ui/date-input';
import {
  useVehicle, useCreateVehicle, useUpdateVehicle, useArchiveVehicle, useRestoreVehicle,
  useVehicleTypes, useGroups,
  useVehicleSummary, useVehicleRoute, useVehicleStops, useVehicleTimeline,
  useVehicleGeofenceEvents, useTripRoute, useTrips, useAlerts,
  POWERTRAIN_TYPES, POWERTRAIN_LABELS,
  VEHICLE_STATUS_LABELS,
  type VehicleInput, type MeterType, type AlertFilters,
} from '@/hooks/useFleet';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { LoadMore } from '@/components/platform/InfiniteList';
import { HistoryRangeBar } from './HistoryRangeBar';
import { speedColor, SPEED_COLORS, durationText, type HistoryRange } from '@/lib/fleetHistoryRange';
import { useAuth } from '@/context/AuthContext';
import { toast } from 'sonner';
import { errorMessage } from '@/lib/errors';
import {
  ArrowLeft, Save, Truck, Archive, RotateCcw,
  Car, SquareParking, Clock, Fuel, Zap, AlertTriangle,
  MapPin, Wrench, DollarSign, AlertOctagon,
  Play, Pause, ChevronRight,
} from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip,
  ResponsiveContainer,
} from 'recharts';

const METER_TYPES: { value: MeterType; label: string }[] = [
  { value: 'odometer', label: 'Odometer' },
  { value: 'engine_hours', label: 'Engine Hours' },
  { value: 'both', label: 'Both' },
];

export default function VehiclePage() {
  const { id } = useParams<{ id: string }>();
  const isNew = !id || id === 'new';
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { hasPermission } = useAuth();

  const { data: vehicle, isLoading } = useVehicle(isNew ? undefined : id);
  const { data: vehicleTypes } = useVehicleTypes();
  const { data: groups } = useGroups();
  const createMut = useCreateVehicle();
  const updateMut = useUpdateVehicle();
  const archiveMut = useArchiveVehicle();
  const restoreMut = useRestoreVehicle();

  const [wizardStep, setWizardStep] = useState(1);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [archiveReason, setArchiveReason] = useState('');
  const [form, setForm] = useState<VehicleInput>({
    plate: '', make: '', model: '', powertrain: 'diesel',
  });

  // Populate form when vehicle loads
  const [populated, setPopulated] = useState(false);
  if (vehicle && !populated && !isNew) {
    setForm({
      plate: vehicle.plate, vin: vehicle.vin, engine_number: vehicle.engine_number,
      make: vehicle.make, model: vehicle.model,
      year: vehicle.year, color: vehicle.color,
      seats: vehicle.seats, payload_kg: vehicle.payload_kg,
      type_id: vehicle.type_id, group_id: vehicle.group_id,
      powertrain: vehicle.powertrain, tank_capacity_litres: vehicle.tank_capacity_litres,
      battery_capacity_kwh: vehicle.battery_capacity_kwh, tyre_size: vehicle.tyre_size,
      meter_type: vehicle.meter_type,
      current_odometer_km: vehicle.current_odometer_km,
      current_engine_hours: vehicle.current_engine_hours,
      purchase_date: vehicle.purchase_date, purchase_price: vehicle.purchase_price,
      driver_id: vehicle.driver_id, department: vehicle.department,
      branch_id: vehicle.branch_id, company_id: vehicle.company_id,
    });
    setPopulated(true);
  }

  const set = (key: keyof VehicleInput, value: string | number | null) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  async function handleSave() {
    try {
      if (isNew) {
        const v = await createMut.mutateAsync(form);
        toast.success('Vehicle created');
        navigate(`/fleet/vehicles/${v.id}`, { replace: true });
      } else {
        await updateMut.mutateAsync({ id: id!, data: form });
        toast.success('Vehicle updated');
      }
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function handleArchive() {
    if (!id) return;
    try {
      await archiveMut.mutateAsync({ id, reason: archiveReason });
      toast.success('Vehicle archived');
      setArchiveOpen(false);
      navigate('/fleet/vehicles');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function handleRestore() {
    if (!id) return;
    try {
      await restoreMut.mutateAsync(id);
      toast.success('Vehicle restored');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  if (!isNew && isLoading) {
    return <div className="flex items-center justify-center h-64"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" /></div>;
  }

  // ── New Vehicle Wizard ────────────────────────────────────────
  if (isNew) {
    return (
      <div className="p-4 md:p-6 max-w-2xl mx-auto space-y-4">
        <Button variant="ghost" size="sm" onClick={() => navigate('/fleet/vehicles')} aria-label="Back to vehicles">
          <ArrowLeft className="h-3.5 w-3.5 mr-1" /> Vehicles
        </Button>
        <h1 className="text-lg font-bold flex items-center gap-2"><Truck className="h-5 w-5 text-lime-600" /> Add Vehicle</h1>

        {/* Step indicators */}
        <div className="flex items-center gap-2 text-xs">
          {[1, 2, 3].map((s) => (
            <div key={s} className={`flex items-center gap-1 ${s === wizardStep ? 'text-primary font-bold' : 'text-muted-foreground'}`}>
              <span className={`flex items-center justify-center h-5 w-5 rounded-full text-[10px] font-bold ${s === wizardStep ? 'bg-primary text-primary-foreground' : s < wizardStep ? 'bg-success text-white' : 'bg-muted'}`}>{s}</span>
              {s === 1 ? 'Details' : s === 2 ? 'Specs' : 'Assignment'}
              {s < 3 && <span className="text-muted-foreground mx-1">&rarr;</span>}
            </div>
          ))}
        </div>

        <Card>
          <CardContent className="p-4 space-y-4">
            {wizardStep === 1 && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs">Vehicle Type</Label>
                    <Select value={form.type_id ?? ''} onValueChange={(v) => set('type_id', v || null)}>
                      <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Select type" /></SelectTrigger>
                      <SelectContent>
                        {(vehicleTypes ?? []).map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-xs">Powertrain</Label>
                    <Select value={form.powertrain ?? 'diesel'} onValueChange={(v) => set('powertrain', v)}>
                      <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>{POWERTRAIN_TYPES.map((p) => <SelectItem key={p} value={p}>{POWERTRAIN_LABELS[p]}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div><Label className="text-xs">Plate Number</Label><Input className="h-8 text-sm" value={form.plate ?? ''} onChange={(e) => set('plate', e.target.value)} placeholder="AA-12345" /></div>
                  <div><Label className="text-xs">VIN</Label><Input className="h-8 text-sm" value={form.vin ?? ''} onChange={(e) => set('vin', e.target.value || null)} placeholder="17 characters" /></div>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div><Label className="text-xs">Make</Label><Input className="h-8 text-sm" value={form.make ?? ''} onChange={(e) => set('make', e.target.value)} placeholder="Toyota" /></div>
                  <div><Label className="text-xs">Model</Label><Input className="h-8 text-sm" value={form.model ?? ''} onChange={(e) => set('model', e.target.value)} placeholder="Land Cruiser" /></div>
                  <div><Label className="text-xs">Year</Label><Input className="h-8 text-sm" type="number" value={form.year ?? ''} onChange={(e) => set('year', e.target.value ? Number(e.target.value) : null)} placeholder="2024" /></div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div><Label className="text-xs">Color</Label><Input className="h-8 text-sm" value={form.color ?? ''} onChange={(e) => set('color', e.target.value || null)} placeholder="White" /></div>
                  <div><Label className="text-xs">Engine Number</Label><Input className="h-8 text-sm" value={form.engine_number ?? ''} onChange={(e) => set('engine_number', e.target.value || null)} /></div>
                </div>
              </>
            )}
            {wizardStep === 2 && (
              <>
                <p className="text-xs text-muted-foreground">Vehicle specifications and metering.</p>
                <div className="grid grid-cols-2 gap-3">
                  <div><Label className="text-xs">Seats</Label><Input className="h-8 text-sm" type="number" value={form.seats ?? ''} onChange={(e) => set('seats', e.target.value ? Number(e.target.value) : null)} /></div>
                  <div><Label className="text-xs">Payload (kg)</Label><Input className="h-8 text-sm" type="number" value={form.payload_kg ?? ''} onChange={(e) => set('payload_kg', e.target.value ? Number(e.target.value) : null)} /></div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div><Label className="text-xs">Tank Capacity (L)</Label><Input className="h-8 text-sm" type="number" value={form.tank_capacity_litres ?? ''} onChange={(e) => set('tank_capacity_litres', e.target.value ? Number(e.target.value) : null)} /></div>
                  <div><Label className="text-xs">Battery Capacity (kWh)</Label><Input className="h-8 text-sm" type="number" value={form.battery_capacity_kwh ?? ''} onChange={(e) => set('battery_capacity_kwh', e.target.value ? Number(e.target.value) : null)} /></div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div><Label className="text-xs">Tyre Size</Label><Input className="h-8 text-sm" value={form.tyre_size ?? ''} onChange={(e) => set('tyre_size', e.target.value || null)} placeholder="215/55R17" /></div>
                  <div>
                    <Label className="text-xs">Meter Type</Label>
                    <Select value={form.meter_type ?? ''} onValueChange={(v) => set('meter_type', v || null)}>
                      <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Select" /></SelectTrigger>
                      <SelectContent>{METER_TYPES.map((m) => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div><Label className="text-xs">Current Odometer (km)</Label><Input className="h-8 text-sm" type="number" value={form.current_odometer_km ?? ''} onChange={(e) => set('current_odometer_km', e.target.value ? Number(e.target.value) : null)} /></div>
                  <div><Label className="text-xs">Current Engine Hours</Label><Input className="h-8 text-sm" type="number" value={form.current_engine_hours ?? ''} onChange={(e) => set('current_engine_hours', e.target.value ? Number(e.target.value) : null)} /></div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div><Label className="text-xs">Purchase Date</Label><DateInput className="h-8 text-sm" value={form.purchase_date ?? ''} onChange={(e) => set('purchase_date', e.target.value || null)} /></div>
                  <div><Label className="text-xs">Purchase Price</Label><Input className="h-8 text-sm" type="number" value={form.purchase_price ?? ''} onChange={(e) => set('purchase_price', e.target.value ? Number(e.target.value) : null)} /></div>
                </div>
              </>
            )}
            {wizardStep === 3 && (
              <>
                <p className="text-xs text-muted-foreground">Assign this vehicle to a group and department.</p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs">Fleet Group</Label>
                    <Select value={form.group_id ?? ''} onValueChange={(v) => set('group_id', v || null)}>
                      <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Select group" /></SelectTrigger>
                      <SelectContent>
                        {(groups ?? []).map((g) => <SelectItem key={g.id} value={g.id}>{g.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div><Label className="text-xs">Department</Label><Input className="h-8 text-sm" value={form.department ?? ''} onChange={(e) => set('department', e.target.value || null)} placeholder="e.g. Sales" /></div>
                </div>
              </>
            )}
          </CardContent>
        </Card>

        <div className="flex justify-between">
          <Button size="sm" variant="outline" disabled={wizardStep === 1} onClick={() => setWizardStep((s) => s - 1)} aria-label="Previous step">Back</Button>
          {wizardStep < 3 ? (
            <Button size="sm" onClick={() => setWizardStep((s) => s + 1)} aria-label="Next step">Next</Button>
          ) : (
            <Button size="sm" onClick={handleSave} disabled={createMut.isPending} aria-label="Create vehicle">
              <Save className="h-3.5 w-3.5 mr-1" /> Create Vehicle
            </Button>
          )}
        </div>
      </div>
    );
  }

  // ── Vehicle Detail ────────────────────────────────────────
  return (
    <div className="p-4 md:p-6 max-w-[1200px] mx-auto space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => navigate('/fleet/vehicles')} aria-label="Back to vehicles">
            <ArrowLeft className="h-3.5 w-3.5 mr-1" /> Vehicles
          </Button>
          <h1 className="text-lg font-bold">{vehicle?.plate}</h1>
          {vehicle && <Badge variant="outline" className="text-xs">{VEHICLE_STATUS_LABELS[vehicle.status]}</Badge>}
        </div>
        <div className="flex items-center gap-2">
          {hasPermission('edit_vehicles') && vehicle?.status !== 'archived' && (
            <Button size="sm" onClick={handleSave} disabled={updateMut.isPending} aria-label="Save changes">
              <Save className="h-3.5 w-3.5 mr-1" /> Save
            </Button>
          )}
          {hasPermission('archive_vehicles') && vehicle?.status === 'active' && (
            <Button size="sm" variant="destructive" onClick={() => setArchiveOpen(true)} aria-label="Archive vehicle">
              <Archive className="h-3.5 w-3.5 mr-1" /> Archive
            </Button>
          )}
          {hasPermission('edit_vehicles') && vehicle?.status === 'archived' && (
            <Button size="sm" variant="outline" onClick={handleRestore} disabled={restoreMut.isPending} aria-label="Restore vehicle">
              <RotateCcw className="h-3.5 w-3.5 mr-1" /> Restore
            </Button>
          )}
        </div>
      </div>

      <Tabs defaultValue={searchParams.get('tab') ?? 'overview'} onValueChange={(v) => { const p = new URLSearchParams(searchParams); p.set('tab', v); setSearchParams(p, { replace: true }); }}>
        <TabsList className="text-xs flex-wrap">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="specs">Specs</TabsTrigger>
          {hasPermission('view_trips') && <TabsTrigger value="history">History</TabsTrigger>}
          <TabsTrigger value="trips">Trips</TabsTrigger>
          <TabsTrigger value="fuel">Fuel / Energy</TabsTrigger>
          <TabsTrigger value="maintenance">Maintenance</TabsTrigger>
          <TabsTrigger value="alerts">Alerts</TabsTrigger>
          <TabsTrigger value="documents">Documents</TabsTrigger>
          <TabsTrigger value="costs">Costs</TabsTrigger>
          <TabsTrigger value="rentals">Rentals</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4 mt-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Vehicle Info */}
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-sm">Vehicle Information</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div><Label className="text-xs">Plate</Label><Input className="h-8 text-sm" value={form.plate ?? ''} onChange={(e) => set('plate', e.target.value)} /></div>
                  <div><Label className="text-xs">VIN</Label><Input className="h-8 text-sm" value={form.vin ?? ''} onChange={(e) => set('vin', e.target.value || null)} /></div>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div><Label className="text-xs">Make</Label><Input className="h-8 text-sm" value={form.make ?? ''} onChange={(e) => set('make', e.target.value)} /></div>
                  <div><Label className="text-xs">Model</Label><Input className="h-8 text-sm" value={form.model ?? ''} onChange={(e) => set('model', e.target.value)} /></div>
                  <div><Label className="text-xs">Year</Label><Input className="h-8 text-sm" type="number" value={form.year ?? ''} onChange={(e) => set('year', e.target.value ? Number(e.target.value) : null)} /></div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs">Type</Label>
                    <Select value={form.type_id ?? ''} onValueChange={(v) => set('type_id', v || null)}>
                      <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Select type" /></SelectTrigger>
                      <SelectContent>{(vehicleTypes ?? []).map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-xs">Powertrain</Label>
                    <Select value={form.powertrain ?? ''} onValueChange={(v) => set('powertrain', v)}>
                      <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>{POWERTRAIN_TYPES.map((p) => <SelectItem key={p} value={p}>{POWERTRAIN_LABELS[p]}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Status */}
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-sm">Current Status</CardTitle></CardHeader>
              <CardContent className="space-y-2 text-xs">
                <div className="flex justify-between"><span className="text-muted-foreground">Driver</span><span className="font-medium">{vehicle?.driver_name || 'Unassigned'}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Odometer</span><span className="font-mono">{(vehicle?.current_odometer_km ?? 0).toLocaleString()} km</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Engine Hours</span><span className="font-mono">{(vehicle?.current_engine_hours ?? 0).toLocaleString()} h</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Group</span><span>{vehicle?.group_name || '—'}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Department</span><span>{vehicle?.department || '—'}</span></div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="specs" className="mt-4">
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-sm">Specifications</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div><Label className="text-xs">Seats</Label><Input className="h-8 text-sm" type="number" value={form.seats ?? ''} onChange={(e) => set('seats', e.target.value ? Number(e.target.value) : null)} /></div>
                <div><Label className="text-xs">Payload (kg)</Label><Input className="h-8 text-sm" type="number" value={form.payload_kg ?? ''} onChange={(e) => set('payload_kg', e.target.value ? Number(e.target.value) : null)} /></div>
                <div><Label className="text-xs">Tank Capacity (L)</Label><Input className="h-8 text-sm" type="number" value={form.tank_capacity_litres ?? ''} onChange={(e) => set('tank_capacity_litres', e.target.value ? Number(e.target.value) : null)} /></div>
                <div><Label className="text-xs">Battery (kWh)</Label><Input className="h-8 text-sm" type="number" value={form.battery_capacity_kwh ?? ''} onChange={(e) => set('battery_capacity_kwh', e.target.value ? Number(e.target.value) : null)} /></div>
                <div><Label className="text-xs">Tyre Size</Label><Input className="h-8 text-sm" value={form.tyre_size ?? ''} onChange={(e) => set('tyre_size', e.target.value || null)} /></div>
                <div><Label className="text-xs">Engine Number</Label><Input className="h-8 text-sm" value={form.engine_number ?? ''} onChange={(e) => set('engine_number', e.target.value || null)} /></div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* History tab */}
        {hasPermission('view_trips') && (
          <TabsContent value="history" className="mt-4">
            <VehicleHistoryTab vehicleId={id!} powertrain={vehicle?.powertrain ?? 'diesel'} />
          </TabsContent>
        )}

        {/* Other tabs show placeholder content */}
        {['trips', 'fuel', 'maintenance', 'alerts', 'documents', 'costs', 'rentals'].map((tab) => (
          <TabsContent key={tab} value={tab} className="mt-4">
            <Card>
              <CardContent className="flex items-center justify-center h-48 text-sm text-muted-foreground">
                {tab.charAt(0).toUpperCase() + tab.slice(1)} details for this vehicle.
                <br />Navigate to the full {tab} page for comprehensive management.
              </CardContent>
            </Card>
          </TabsContent>
        ))}
      </Tabs>

      {/* Archive Dialog */}
      <Dialog open={archiveOpen} onOpenChange={setArchiveOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Archive Vehicle</DialogTitle>
            <DialogDescription>This vehicle will be marked as archived. Enter a reason (optional).</DialogDescription>
          </DialogHeader>
          <div>
            <Label className="text-xs">Reason</Label>
            <Textarea
              value={archiveReason}
              onChange={(e) => setArchiveReason(e.target.value)}
              placeholder="e.g. Sold, scrapped, stolen..."
              className="text-sm"
            />
          </div>
          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setArchiveOpen(false)} aria-label="Cancel archive">Cancel</Button>
            <Button size="sm" variant="destructive" onClick={handleArchive} disabled={archiveMut.isPending} aria-label="Confirm archive">Archive</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ── History Tab ───────────────────────────────────────────────────────

const TIMELINE_ICONS: Record<string, typeof Car> = {
  trip: Car, parking: SquareParking, idle: Clock, refuel: Fuel,
  charging: Zap, alert: AlertTriangle, geofence: MapPin,
  service: Wrench, cost: DollarSign, incident: AlertOctagon,
};

const PLAYBACK_SPEEDS = [1, 10, 60];

function VehicleHistoryTab({ vehicleId, powertrain }: { vehicleId: string; powertrain: string }) {
  const [range, setRange] = useState<HistoryRange | null>(null);
  const [rangeError, setRangeError] = useState<string | null>(null);
  const [subTab, setSubTab] = useState('timeline');
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);
  const [severityFilter, setSeverityFilter] = useState<string>('');

  // Data hooks
  const summary = useVehicleSummary(vehicleId, range);
  const route = useVehicleRoute(vehicleId, range);
  const timeline = useVehicleTimeline(vehicleId, range);
  const stops = useVehicleStops(vehicleId, range);
  const geofenceEvents = useVehicleGeofenceEvents(vehicleId, range);
  const tripRoute = useTripRoute(selectedTripId ?? undefined);
  const trips = useTrips(vehicleId, { from: range?.from, to: range?.to });
  const alerts = useAlerts({ vehicle_id: vehicleId, severity: (severityFilter || undefined) as AlertFilters['severity'] });

  // Set error from backend 400
  useEffect(() => {
    if (summary.error) {
      const msg = (summary.error as Error).message ?? 'Failed to load history';
      setRangeError(msg);
    } else {
      setRangeError(null);
    }
  }, [summary.error]);

  const handleRange = useCallback((r: HistoryRange) => {
    setRange(r);
    setRangeError(null);
    setSelectedTripId(null);
  }, []);

  // Leaflet refs
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<L.Map | null>(null);
  const LRef = useRef<typeof import('leaflet') | null>(null);
  const [leafletReady, setLeafletReady] = useState(false);
  const layersRef = useRef<L.LayerGroup | null>(null);

  // Playback state
  const [playing, setPlaying] = useState(false);
  const [playSpeed, setPlaySpeed] = useState(10);
  const [playIndex, setPlayIndex] = useState(0);
  const playIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const vehicleMarkerRef = useRef<L.CircleMarker | null>(null);

  // Dynamic import leaflet
  useEffect(() => {
    let cancelled = false;
    import('leaflet').then((mod) => {
      if (cancelled) return;
      if (!document.querySelector('link[href*="leaflet.css"]')) {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
        document.head.appendChild(link);
      }
      LRef.current = mod;
      setLeafletReady(true);
    });
    return () => { cancelled = true; };
  }, []);

  // Init map
  useEffect(() => {
    if (!leafletReady || !mapRef.current || mapInstance.current) return;
    const L = LRef.current!;
    const map = L.map(mapRef.current).setView([9.02, 38.75], 12);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a>',
      maxZoom: 19,
    }).addTo(map);
    layersRef.current = L.layerGroup().addTo(map);
    mapInstance.current = map;
    return () => {
      map.remove();
      mapInstance.current = null;
      layersRef.current = null;
    };
  }, [leafletReady]);

  // Draw route on map
  const activeRoutePoints = selectedTripId ? tripRoute.data?.points : route.data?.points;
  const activeBounds = selectedTripId ? tripRoute.data?.bounds : route.data?.bounds;
  const activeStops = selectedTripId ? [] : (route.data?.stops ?? []);

  useEffect(() => {
    if (!mapInstance.current || !LRef.current || !layersRef.current) return;
    const L = LRef.current;
    const lg = layersRef.current;
    lg.clearLayers();
    vehicleMarkerRef.current = null;

    const pts = activeRoutePoints;
    if (!pts || pts.length === 0) return;

    // Draw speed-coloured polyline segments
    for (let i = 1; i < pts.length; i++) {
      const color = speedColor(pts[i].speed);
      L.polyline([[pts[i - 1].lat, pts[i - 1].lon], [pts[i].lat, pts[i].lon]], {
        color, weight: 3, opacity: 0.8,
      }).addTo(lg);
    }

    // Start marker (green)
    L.circleMarker([pts[0].lat, pts[0].lon], {
      radius: 7, fillColor: '#22c55e', color: '#16a34a', weight: 2, fillOpacity: 1,
    }).bindPopup(`<b>Start</b><br/>${new Date(pts[0].t).toLocaleString()}`).addTo(lg);

    // End marker (red)
    const last = pts[pts.length - 1];
    L.circleMarker([last.lat, last.lon], {
      radius: 7, fillColor: '#ef4444', color: '#dc2626', weight: 2, fillOpacity: 1,
    }).bindPopup(`<b>End</b><br/>${new Date(last.t).toLocaleString()}`).addTo(lg);

    // Stop markers
    for (const s of activeStops) {
      const color = s.kind === 'parking' ? '#3b82f6' : '#eab308';
      const label = s.kind === 'parking' ? 'P' : 'I';
      L.circleMarker([s.lat, s.lon], {
        radius: 6, fillColor: color, color, weight: 2, fillOpacity: 0.9,
      }).bindPopup(
        `<b>${s.kind === 'parking' ? 'Parked' : 'Idle'}</b><br/>${durationText(s.duration_seconds)}<br/>${new Date(s.start_time).toLocaleTimeString()} - ${new Date(s.end_time).toLocaleTimeString()}`,
      ).bindTooltip(label, { permanent: true, direction: 'center', className: 'text-[9px] font-bold !bg-transparent !border-0 !shadow-none !text-white' }).addTo(lg);
    }

    // Alert markers (from summary)
    const alertItems = (timeline.data?.data ?? []).filter((t) => t.kind === 'alert' && t.lat != null && t.lon != null);
    for (const a of alertItems) {
      L.circleMarker([a.lat!, a.lon!], {
        radius: 5, fillColor: '#ef4444', color: '#dc2626', weight: 2, fillOpacity: 0.8,
      }).bindPopup(`<b>Alert</b><br/>${a.title}`).addTo(lg);
    }

    // Fit bounds
    if (activeBounds) {
      mapInstance.current!.fitBounds([[activeBounds.south, activeBounds.west], [activeBounds.north, activeBounds.east]], { padding: [30, 30] });
    }

    setPlayIndex(0);
    setPlaying(false);
  }, [activeRoutePoints, activeBounds, activeStops, leafletReady, timeline.data]);

  // Playback
  useEffect(() => {
    if (playIntervalRef.current) {
      clearInterval(playIntervalRef.current);
      playIntervalRef.current = null;
    }
    if (!playing || !activeRoutePoints?.length) return;
    const pts = activeRoutePoints;
    playIntervalRef.current = setInterval(() => {
      setPlayIndex((i) => {
        const next = i + 1;
        if (next >= pts.length) {
          setPlaying(false);
          return i;
        }
        return next;
      });
    }, 1000 / playSpeed);
    return () => {
      if (playIntervalRef.current) clearInterval(playIntervalRef.current);
    };
  }, [playing, playSpeed, activeRoutePoints]);

  // Move vehicle marker during playback
  useEffect(() => {
    if (!LRef.current || !layersRef.current || !activeRoutePoints?.length) return;
    const L = LRef.current;
    const pt = activeRoutePoints[playIndex];
    if (!pt) return;
    if (vehicleMarkerRef.current) {
      vehicleMarkerRef.current.setLatLng([pt.lat, pt.lon]);
      vehicleMarkerRef.current.setPopupContent(`${new Date(pt.t).toLocaleTimeString()} - ${Math.round(pt.speed)} km/h`);
    } else {
      vehicleMarkerRef.current = L.circleMarker([pt.lat, pt.lon], {
        radius: 8, fillColor: '#8b5cf6', color: '#7c3aed', weight: 3, fillOpacity: 1,
      }).bindPopup(`${new Date(pt.t).toLocaleTimeString()} - ${Math.round(pt.speed)} km/h`).addTo(layersRef.current!);
    }
  }, [playIndex, activeRoutePoints]);

  const panTo = useCallback((lat: number, lon: number) => {
    mapInstance.current?.setView([lat, lon], 16, { animate: true });
  }, []);

  const s = summary.data;
  const isElectric = powertrain === 'electric';
  const isHybrid = powertrain === 'hybrid' || powertrain === 'plugin_hybrid';
  const showFuel = !isElectric;
  const showCharging = isElectric || isHybrid || (s?.charging.count ?? 0) > 0;
  const hasPoints = (route.data?.total_points ?? 0) > 0;
  const isSingleDay = range && range.from.slice(0, 10) === new Date(new Date(range.to).getTime() - 86400000).toISOString().slice(0, 10);

  return (
    <div className="space-y-4">
      <HistoryRangeBar onRange={handleRange} error={rangeError} />

      {summary.isLoading && (
        <div className="flex items-center justify-center py-8">
          <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary" />
        </div>
      )}

      {s && (
        <>
          {/* Summary cards */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <SummaryCard label="Distance" value={`${s.distance_km.toFixed(1)} km`} />
            <SummaryCard label="Driving" value={durationText(s.trips.driving_seconds)} />
            <SummaryCard label="Idling" value={durationText(s.trips.idle_seconds)} />
            <SummaryCard label="Trips" value={String(s.trips.count)} />
            <SummaryCard label="Max speed" value={`${s.trips.max_speed} km/h`} />
            <SummaryCard label="Avg speed" value={`${s.trips.avg_speed} km/h`} />
            <SummaryCard label="Parking" value={`${s.stops.parking_count} (${durationText(s.stops.parking_seconds)})`} />
            <SummaryCard label="Longest park" value={durationText(s.stops.longest_parking_seconds)} />
            {showFuel && <SummaryCard label="Fuel" value={`${s.fuel.litres.toFixed(1)} L (${s.fuel.cost.toFixed(0)} ETB)`} />}
            {showFuel && s.fuel.litres_per_100km != null && <SummaryCard label="L/100km" value={String(s.fuel.litres_per_100km)} />}
            {showCharging && <SummaryCard label="Charging" value={`${s.charging.kwh.toFixed(1)} kWh (${s.charging.cost.toFixed(0)} ETB)`} />}
            {showCharging && s.charging.kwh_per_100km != null && <SummaryCard label="kWh/100km" value={String(s.charging.kwh_per_100km)} />}
            <SummaryCard label="Alerts" value={`${s.alerts.total}${s.alerts.critical ? ` (${s.alerts.critical} crit)` : ''}`} />
            <SummaryCard label="Services" value={`${s.services.count} (${s.services.cost.toFixed(0)} ETB)`} />
            <SummaryCard label="Other costs" value={`${s.costs.total.toFixed(0)} ETB`} />
          </div>

          {/* Map */}
          {hasPoints ? (
            <Card>
              <CardContent className="p-0 relative">
                <div ref={mapRef} className="h-[400px] rounded-lg" />
                {!leafletReady && (
                  <div className="absolute inset-0 flex items-center justify-center bg-background/50">
                    <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary" />
                  </div>
                )}
                {route.data?.thinned && (
                  <p className="text-[10px] text-muted-foreground px-3 py-1">
                    Route thinned from {route.data.total_points.toLocaleString()} to {route.data.returned_points.toLocaleString()} points
                  </p>
                )}
                {selectedTripId && (
                  <div className="px-3 py-1">
                    <Button size="sm" variant="outline" className="text-xs h-6" onClick={() => setSelectedTripId(null)}>
                      Show whole range
                    </Button>
                  </div>
                )}
                {/* Speed legend */}
                <div className="absolute bottom-3 right-3 bg-background/90 rounded px-2 py-1 text-[10px] space-y-0.5 z-[1000]">
                  {SPEED_COLORS.map((sc) => (
                    <div key={sc.label} className="flex items-center gap-1.5">
                      <span className="inline-block w-3 h-1 rounded" style={{ backgroundColor: sc.color }} />
                      <span>{sc.label}</span>
                    </div>
                  ))}
                </div>
                {/* Playback controls */}
                {activeRoutePoints && activeRoutePoints.length > 1 && (
                  <div className="flex items-center gap-2 px-3 py-2 border-t">
                    <Button
                      size="sm" variant="outline" className="h-7 w-7 p-0"
                      onClick={() => { playing ? setPlaying(false) : setPlaying(true); }}
                      aria-label={playing ? 'Pause playback' : 'Play route'}
                      title={playing ? 'Pause playback' : 'Play route'}
                    >
                      {playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                    </Button>
                    <select
                      value={playSpeed}
                      onChange={(e) => setPlaySpeed(Number(e.target.value))}
                      className="text-xs h-7 px-1 border rounded bg-background"
                      aria-label="Playback speed"
                    >
                      {PLAYBACK_SPEEDS.map((sp) => (
                        <option key={sp} value={sp}>x{sp}</option>
                      ))}
                    </select>
                    <input
                      type="range"
                      min={0}
                      max={(activeRoutePoints.length - 1) || 0}
                      value={playIndex}
                      onChange={(e) => { setPlayIndex(Number(e.target.value)); setPlaying(false); }}
                      className="flex-1 h-1"
                      aria-label="Route playback position"
                    />
                    <span className="text-[10px] text-muted-foreground whitespace-nowrap">
                      {activeRoutePoints[playIndex] ? new Date(activeRoutePoints[playIndex].t).toLocaleTimeString() : ''}
                      {activeRoutePoints[playIndex] ? ` ${Math.round(activeRoutePoints[playIndex].speed)} km/h` : ''}
                    </span>
                  </div>
                )}
              </CardContent>
            </Card>
          ) : (
            !summary.isLoading && (
              <Card>
                <CardContent className="flex items-center justify-center h-32 text-sm text-muted-foreground">
                  No positions in this range
                </CardContent>
              </Card>
            )
          )}

          {/* Sub-tabs */}
          <Tabs value={subTab} onValueChange={setSubTab}>
            <TabsList className="text-xs flex-wrap">
              <TabsTrigger value="timeline">Timeline</TabsTrigger>
              <TabsTrigger value="trips">Trips</TabsTrigger>
              <TabsTrigger value="stops">Stops & Parking</TabsTrigger>
              {showFuel && <TabsTrigger value="fuel">Fuel</TabsTrigger>}
              {showCharging && <TabsTrigger value="charging">Charging</TabsTrigger>}
              <TabsTrigger value="alerts">Alerts</TabsTrigger>
              <TabsTrigger value="geofences">Geofences</TabsTrigger>
              <TabsTrigger value="byday">By day</TabsTrigger>
            </TabsList>

            {/* Timeline */}
            <TabsContent value="timeline" className="mt-3">
              {timeline.isLoading ? (
                <div className="flex items-center justify-center py-8"><div className="animate-spin rounded-full h-5 w-5 border-b-2 border-primary" /></div>
              ) : (
                <div className="space-y-1">
                  {(timeline.data?.data ?? []).map((item, i) => {
                    const Icon = TIMELINE_ICONS[item.kind] ?? ChevronRight;
                    return (
                      <button
                        key={`${item.at}-${i}`}
                        className="flex items-start gap-2 w-full text-left px-2 py-1.5 rounded hover:bg-muted/50 transition-colors"
                        onClick={() => {
                          if (item.lat != null && item.lon != null) panTo(item.lat, item.lon);
                          if (item.kind === 'trip' && item.ref_id) setSelectedTripId(item.ref_id);
                        }}
                      >
                        <Icon className={`h-3.5 w-3.5 mt-0.5 shrink-0 ${item.severity === 'critical' ? 'text-destructive' : item.severity === 'high' ? 'text-warning-foreground' : 'text-muted-foreground'}`} />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium truncate">{item.title}</p>
                          {item.detail && <p className="text-[10px] text-muted-foreground truncate">{item.detail}</p>}
                        </div>
                        <span className="text-[10px] text-muted-foreground whitespace-nowrap shrink-0">
                          {item.all_day ? new Date(item.at).toLocaleDateString() : new Date(item.at).toLocaleTimeString()}
                        </span>
                      </button>
                    );
                  })}
                  {!timeline.data?.data?.length && <p className="text-xs text-muted-foreground text-center py-4">No events in this range</p>}
                </div>
              )}
            </TabsContent>

            {/* Trips */}
            <TabsContent value="trips" className="mt-3">
              {trips.isLoading ? (
                <div className="flex items-center justify-center py-8"><div className="animate-spin rounded-full h-5 w-5 border-b-2 border-primary" /></div>
              ) : !trips.rows.length ? (
                <p className="text-xs text-muted-foreground text-center py-4">No trips in this range</p>
              ) : (
                <>
                  <div className="rounded-lg border overflow-hidden">
                    <Table className="text-xs">
                      <TableHeader className="erp-table-header">
                        <TableRow>
                          <TableHead>Start</TableHead>
                          <TableHead>End</TableHead>
                          <TableHead className="text-right">Distance</TableHead>
                          <TableHead className="text-right">Max speed</TableHead>
                          <TableHead className="text-right">Duration</TableHead>
                          <TableHead className="w-8" />
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {trips.rows.map((t) => (
                          <TableRow key={t.id} className="erp-table-row cursor-pointer" onClick={() => setSelectedTripId(t.id)}>
                            <TableCell className="text-muted-foreground">{new Date(t.start_time).toLocaleTimeString()}</TableCell>
                            <TableCell className="text-muted-foreground">{t.end_time ? new Date(t.end_time).toLocaleTimeString() : 'driving'}</TableCell>
                            <TableCell className="text-right font-mono">{t.distance_km?.toFixed(1)} km</TableCell>
                            <TableCell className="text-right font-mono">{t.max_speed} km/h</TableCell>
                            <TableCell className="text-right">{durationText(t.duration_min * 60)}</TableCell>
                            <TableCell>
                              <Button size="sm" variant="ghost" className="h-5 w-5 p-0" aria-label="Show trip route" title="Show trip route">
                                <MapPin className="h-3 w-3" />
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                  <LoadMore
                    hasNextPage={trips.hasNextPage}
                    isFetchingNextPage={trips.isFetchingNextPage}
                    fetchNextPage={trips.fetchNextPage}
                    loaded={trips.rows.length}
                    total={trips.total}
                    noun="trips"
                  />
                </>
              )}
            </TabsContent>

            {/* Stops & Parking */}
            <TabsContent value="stops" className="mt-3">
              {stops.isLoading ? (
                <div className="flex items-center justify-center py-8"><div className="animate-spin rounded-full h-5 w-5 border-b-2 border-primary" /></div>
              ) : (
                <div className="space-y-3">
                  {stops.data?.summary && (
                    <div className="flex flex-wrap gap-4 text-xs">
                      <span>Parking: <strong>{stops.data.summary.parking_count}</strong> ({durationText(stops.data.summary.parking_seconds)})</span>
                      <span>Idle: <strong>{stops.data.summary.idle_count}</strong> ({durationText(stops.data.summary.idle_seconds)})</span>
                    </div>
                  )}
                  <div className="space-y-1">
                    {(stops.data?.data ?? []).map((st, i) => (
                      <button
                        key={`${st.start_time}-${i}`}
                        className="flex items-center gap-2 w-full text-left px-2 py-1.5 rounded hover:bg-muted/50 transition-colors"
                        onClick={() => panTo(st.lat, st.lon)}
                      >
                        {st.kind === 'parking' ? <SquareParking className="h-3.5 w-3.5 text-primary shrink-0" /> : <Clock className="h-3.5 w-3.5 text-warning-foreground shrink-0" />}
                        <div className="flex-1 min-w-0">
                          <span className="text-xs font-medium">{st.kind === 'parking' ? 'Parked' : 'Idle'} {durationText(st.duration_seconds)}{st.ongoing ? ' (still)' : ''}</span>
                        </div>
                        <span className="text-[10px] text-muted-foreground whitespace-nowrap">
                          {new Date(st.start_time).toLocaleTimeString()} - {new Date(st.end_time).toLocaleTimeString()}
                        </span>
                      </button>
                    ))}
                    {!stops.data?.data?.length && <p className="text-xs text-muted-foreground text-center py-4">No stops in this range</p>}
                  </div>
                </div>
              )}
            </TabsContent>

            {/* Fuel */}
            {showFuel && (
              <TabsContent value="fuel" className="mt-3">
                <div className="space-y-1">
                  {(timeline.data?.data ?? []).filter((t) => t.kind === 'refuel').map((item, i) => (
                    <div key={`fuel-${i}`} className="flex items-center gap-2 px-2 py-1.5 text-xs">
                      <Fuel className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                      <div className="flex-1"><span className="font-medium">{item.title}</span>{item.detail && <span className="text-muted-foreground ml-1">{item.detail}</span>}</div>
                      <span className="text-[10px] text-muted-foreground">{new Date(item.at).toLocaleString()}</span>
                    </div>
                  ))}
                  {!(timeline.data?.data ?? []).some((t) => t.kind === 'refuel') && <p className="text-xs text-muted-foreground text-center py-4">No fuel logs in this range</p>}
                </div>
              </TabsContent>
            )}

            {/* Charging */}
            {showCharging && (
              <TabsContent value="charging" className="mt-3">
                <div className="space-y-1">
                  {(timeline.data?.data ?? []).filter((t) => t.kind === 'charging').map((item, i) => (
                    <div key={`chg-${i}`} className="flex items-center gap-2 px-2 py-1.5 text-xs">
                      <Zap className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                      <div className="flex-1"><span className="font-medium">{item.title}</span>{item.detail && <span className="text-muted-foreground ml-1">{item.detail}</span>}</div>
                      <span className="text-[10px] text-muted-foreground">{new Date(item.at).toLocaleString()}</span>
                    </div>
                  ))}
                  {!(timeline.data?.data ?? []).some((t) => t.kind === 'charging') && <p className="text-xs text-muted-foreground text-center py-4">No charging sessions in this range</p>}
                </div>
              </TabsContent>
            )}

            {/* Alerts */}
            <TabsContent value="alerts" className="mt-3">
              <div className="flex flex-wrap gap-1 mb-2">
                {(['', 'critical', 'high', 'medium', 'low', 'info'] as const).map((sv) => (
                  <Button
                    key={sv}
                    size="sm"
                    variant={severityFilter === sv ? 'default' : 'outline'}
                    onClick={() => setSeverityFilter(sv)}
                    className="text-xs h-6 px-2"
                  >
                    {sv || 'All'}
                  </Button>
                ))}
              </div>
              {alerts.isLoading ? (
                <div className="flex items-center justify-center py-8"><div className="animate-spin rounded-full h-5 w-5 border-b-2 border-primary" /></div>
              ) : !alerts.rows.length ? (
                <p className="text-xs text-muted-foreground text-center py-4">No alerts in this range</p>
              ) : (
                <>
                  <div className="space-y-1">
                    {alerts.rows.map((a) => (
                      <div key={a.id} className="flex items-center gap-2 px-2 py-1.5 text-xs">
                        <AlertTriangle className={`h-3.5 w-3.5 shrink-0 ${a.severity === 'critical' ? 'text-destructive' : a.severity === 'high' ? 'text-warning-foreground' : 'text-muted-foreground'}`} />
                        <Badge variant="outline" className="text-[10px]">{a.severity}</Badge>
                        <span className="flex-1 truncate">{a.message}</span>
                        <span className="text-[10px] text-muted-foreground whitespace-nowrap">{new Date(a.created_at).toLocaleString()}</span>
                      </div>
                    ))}
                  </div>
                  <LoadMore
                    hasNextPage={alerts.hasNextPage}
                    isFetchingNextPage={alerts.isFetchingNextPage}
                    fetchNextPage={alerts.fetchNextPage}
                    loaded={alerts.rows.length}
                    total={alerts.total}
                    noun="alerts"
                  />
                </>
              )}
            </TabsContent>

            {/* Geofences */}
            <TabsContent value="geofences" className="mt-3">
              {geofenceEvents.isLoading ? (
                <div className="flex items-center justify-center py-8"><div className="animate-spin rounded-full h-5 w-5 border-b-2 border-primary" /></div>
              ) : !(geofenceEvents.data?.data ?? []).length ? (
                <p className="text-xs text-muted-foreground text-center py-4">No geofence events in this range</p>
              ) : (
                <div className="space-y-1">
                  {(geofenceEvents.data?.data ?? []).map((ev) => (
                    <button
                      key={ev.id}
                      className="flex items-center gap-2 w-full text-left px-2 py-1.5 rounded hover:bg-muted/50 transition-colors text-xs"
                      onClick={() => panTo(ev.lat, ev.lon)}
                    >
                      <MapPin className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                      <span className="font-medium">{ev.event_type === 'enter' ? 'Entered' : ev.event_type === 'exit' ? 'Left' : ev.event_type} {ev.geofence_name}</span>
                      <span className="text-[10px] text-muted-foreground ml-auto whitespace-nowrap">{new Date(ev.occurred_at).toLocaleString()}</span>
                    </button>
                  ))}
                </div>
              )}
            </TabsContent>

            {/* By day */}
            <TabsContent value="byday" className="mt-3 space-y-4">
              {s.days.length > 0 && (
                <>
                  <div className="rounded-lg border overflow-hidden">
                    <Table className="text-xs">
                      <TableHeader className="erp-table-header">
                        <TableRow>
                          <TableHead>Day</TableHead>
                          <TableHead className="text-right">Trips</TableHead>
                          <TableHead className="text-right">Distance</TableHead>
                          <TableHead className="text-right">Driving</TableHead>
                          {showFuel && <TableHead className="text-right">Fuel L</TableHead>}
                          {showCharging && <TableHead className="text-right">kWh</TableHead>}
                          <TableHead className="text-right">Alerts</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {s.days.map((d) => (
                          <TableRow key={d.day} className="erp-table-row">
                            <TableCell>{d.day}</TableCell>
                            <TableCell className="text-right font-mono">{d.trips}</TableCell>
                            <TableCell className="text-right font-mono">{d.distance_km.toFixed(1)}</TableCell>
                            <TableCell className="text-right">{durationText(d.driving_seconds)}</TableCell>
                            {showFuel && <TableCell className="text-right font-mono">{d.fuel_litres.toFixed(1)}</TableCell>}
                            {showCharging && <TableCell className="text-right font-mono">{d.charging_kwh.toFixed(1)}</TableCell>}
                            <TableCell className="text-right">{d.alerts}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                  {/* Chart (only for multi-day ranges) */}
                  {!isSingleDay && s.days.length > 1 && (
                    <Card>
                      <CardHeader className="pb-2"><CardTitle className="text-sm">Distance by day</CardTitle></CardHeader>
                      <CardContent className="h-56">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={s.days} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
                            <CartesianGrid strokeDasharray="3 3" />
                            <XAxis dataKey="day" tick={{ fontSize: 10 }} />
                            <YAxis tick={{ fontSize: 10 }} />
                            <RechartsTooltip contentStyle={{ fontSize: 12 }} />
                            <Bar dataKey="distance_km" fill="var(--success)" name="km" radius={[2, 2, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </CardContent>
                    </Card>
                  )}
                </>
              )}
              {!s.days.length && <p className="text-xs text-muted-foreground text-center py-4">No data for this range</p>}
            </TabsContent>
          </Tabs>
        </>
      )}
    </div>
  );
}

function SummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <Card>
      <CardContent className="p-2.5 text-center">
        <p className="text-sm font-bold">{value}</p>
        <p className="text-[10px] text-muted-foreground">{label}</p>
      </CardContent>
    </Card>
  );
}

// Leaflet type declaration for dynamic import
declare const L: typeof import('leaflet');
