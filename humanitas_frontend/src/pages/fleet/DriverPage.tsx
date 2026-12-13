import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import {
  useDriver, useCreateDriver, useUpdateDriver,
  DRIVER_STATUSES, DRIVER_STATUS_LABELS,
  type DriverInput,
} from '@/hooks/useFleet';
import { useAuth } from '@/context/AuthContext';
import { toast } from 'sonner';
import { errorMessage } from '@/lib/errors';
import { DateInput } from '@/components/ui/date-input';
import { ArrowLeft, Save, Users, ShieldCheck } from 'lucide-react';

export default function DriverPage() {
  const { id } = useParams<{ id: string }>();
  const isNew = !id || id === 'new';
  const navigate = useNavigate();
  const { hasPermission } = useAuth();

  const { data: driver, isLoading } = useDriver(isNew ? undefined : id);
  const createMut = useCreateDriver();
  const updateMut = useUpdateDriver();

  const [form, setForm] = useState<DriverInput>({});
  const [licenceClassesStr, setLicenceClassesStr] = useState('');
  const [populated, setPopulated] = useState(false);

  if (driver && !populated && !isNew) {
    setForm({
      contact_id: driver.contact_id,
      employee_id: driver.employee_id,
      licence_number: driver.licence_number,
      licence_classes: driver.licence_classes,
      licence_expiry: driver.licence_expiry,
      status: driver.status,
      notes: driver.notes,
      branch_id: driver.branch_id,
      company_id: driver.company_id,
    });
    setLicenceClassesStr((driver.licence_classes ?? []).join(', '));
    setPopulated(true);
  }

  const set = (key: keyof DriverInput, value: string | null) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  function handleLicenceClassesChange(val: string) {
    setLicenceClassesStr(val);
    const classes = val.split(',').map((s) => s.trim()).filter(Boolean);
    setForm((prev) => ({ ...prev, licence_classes: classes }));
  }

  async function handleSave() {
    try {
      if (isNew) {
        const d = await createMut.mutateAsync(form);
        toast.success('Driver created');
        navigate(`/fleet/drivers/${d.id}`, { replace: true });
      } else {
        await updateMut.mutateAsync({ id: id!, data: form });
        toast.success('Driver updated');
      }
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  if (!isNew && isLoading) {
    return <div className="flex items-center justify-center h-64"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" /></div>;
  }

  const displayName = driver ? (driver.contact_name || driver.employee_name || driver.licence_number || 'Driver') : 'New Driver';

  return (
    <div className="p-4 md:p-6 max-w-2xl mx-auto space-y-4">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" onClick={() => navigate('/fleet/drivers')} aria-label="Back to drivers">
          <ArrowLeft className="h-3.5 w-3.5 mr-1" /> Drivers
        </Button>
        <h1 className="text-lg font-bold flex items-center gap-2">
          <Users className="h-5 w-5 text-lime-600" />
          {isNew ? 'New Driver' : displayName}
        </h1>
        {driver && driver.safety_score != null && (
          <Badge variant="outline" className="text-xs flex items-center gap-1">
            <ShieldCheck className="h-3 w-3" /> Safety: {driver.safety_score}
          </Badge>
        )}
      </div>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-sm">Driver Information</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">Contact ID</Label>
              <Input className="h-8 text-sm" value={form.contact_id ?? ''} onChange={(e) => set('contact_id', e.target.value || null)} placeholder="Link to existing contact" />
            </div>
            <div>
              <Label className="text-xs">Employee ID</Label>
              <Input className="h-8 text-sm" value={form.employee_id ?? ''} onChange={(e) => set('employee_id', e.target.value || null)} placeholder="Link to existing employee" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div><Label className="text-xs">Licence Number</Label><Input className="h-8 text-sm" value={form.licence_number ?? ''} onChange={(e) => set('licence_number', e.target.value || null)} /></div>
            <div>
              <Label className="text-xs">Licence Classes</Label>
              <Input className="h-8 text-sm" value={licenceClassesStr} onChange={(e) => handleLicenceClassesChange(e.target.value)} placeholder="B, C, D" />
              <p className="text-[10px] text-muted-foreground mt-0.5">Comma-separated</p>
            </div>
            <div><Label className="text-xs">Licence Expiry</Label><DateInput className="h-8 text-sm" value={form.licence_expiry ?? ''} onChange={(e) => set('licence_expiry', e.target.value || null)} /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">Status</Label>
              <Select value={form.status ?? 'active'} onValueChange={(v) => set('status', v)}>
                <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {DRIVER_STATUSES.map((s) => <SelectItem key={s} value={s}>{DRIVER_STATUS_LABELS[s]}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Label className="text-xs">Notes</Label>
            <Textarea
              value={form.notes ?? ''}
              onChange={(e) => set('notes', e.target.value || null)}
              className="text-sm"
              placeholder="Additional notes..."
            />
          </div>
        </CardContent>
      </Card>

      {/* Driver Stats (view mode) */}
      {!isNew && driver && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Card><CardContent className="p-3 text-center"><p className="text-lg font-bold">{driver.safety_score ?? 'N/A'}</p><p className="text-[10px] text-muted-foreground">Safety Score</p></CardContent></Card>
          <Card><CardContent className="p-3 text-center"><p className="text-lg font-bold">{driver.incidents_count}</p><p className="text-[10px] text-muted-foreground">Incidents</p></CardContent></Card>
          <Card><CardContent className="p-3 text-center"><p className="text-lg font-bold">{driver.fines_count}</p><p className="text-[10px] text-muted-foreground">Fines</p></CardContent></Card>
          <Card><CardContent className="p-3 text-center"><p className="text-lg font-bold">{driver.assigned_vehicle_plate ?? 'None'}</p><p className="text-[10px] text-muted-foreground">Assigned Vehicle</p></CardContent></Card>
        </div>
      )}

      {(isNew ? hasPermission('create_drivers') : hasPermission('edit_drivers')) && (
        <div className="flex justify-end">
          <Button size="sm" onClick={handleSave} disabled={createMut.isPending || updateMut.isPending} aria-label="Save driver">
            <Save className="h-3.5 w-3.5 mr-1" /> {isNew ? 'Create Driver' : 'Save'}
          </Button>
        </div>
      )}
    </div>
  );
}
