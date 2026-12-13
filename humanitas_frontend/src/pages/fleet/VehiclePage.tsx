import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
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
  POWERTRAIN_TYPES, POWERTRAIN_LABELS,
  VEHICLE_STATUS_LABELS,
  type VehicleInput, type MeterType,
} from '@/hooks/useFleet';
import { useAuth } from '@/context/AuthContext';
import { toast } from 'sonner';
import { errorMessage } from '@/lib/errors';
import { ArrowLeft, Save, Truck, Archive, RotateCcw } from 'lucide-react';

const METER_TYPES: { value: MeterType; label: string }[] = [
  { value: 'odometer', label: 'Odometer' },
  { value: 'engine_hours', label: 'Engine Hours' },
  { value: 'both', label: 'Both' },
];

export default function VehiclePage() {
  const { id } = useParams<{ id: string }>();
  const isNew = !id || id === 'new';
  const navigate = useNavigate();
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
              <span className={`flex items-center justify-center h-5 w-5 rounded-full text-[10px] font-bold ${s === wizardStep ? 'bg-primary text-primary-foreground' : s < wizardStep ? 'bg-green-500 text-white' : 'bg-muted'}`}>{s}</span>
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

      <Tabs defaultValue="overview">
        <TabsList className="text-xs">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="specs">Specs</TabsTrigger>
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
