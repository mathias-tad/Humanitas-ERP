import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { EntityPicker } from '@/components/platform/EntityPicker';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import {
  useManufacturingSettings,
  useUpdateManufacturingSettings,
  type ManufacturingSettingsInput,
} from '@/hooks/useManufacturing';

interface Form {
  auto_reserve_materials: boolean;
  auto_create_work_orders: boolean;
  allow_overproduction: boolean;
  default_location_src: string | null;
  default_location_dest: string | null;
  mo_numbering_prefix: string;
  next_mo_number: string;
}

/** Manufacturing settings of the company in the switcher (featureslist, Manufacturing). */
export default function ManufacturingSettingsPage() {
  const { hasPermission } = useAuth();
  const editable = hasPermission('edit_manufacturing_settings');
  const settings = useManufacturingSettings();
  const updateMut = useUpdateManufacturingSettings();
  const [form, setForm] = useState<Form | null>(null);

  useEffect(() => {
    const s = settings.data;
    if (!s) return;
    setForm({
      auto_reserve_materials: s.auto_reserve_materials,
      auto_create_work_orders: s.auto_create_work_orders,
      allow_overproduction: !!s.allow_overproduction,
      default_location_src: s.default_location_src,
      default_location_dest: s.default_location_dest,
      mo_numbering_prefix: s.mo_numbering_prefix ?? 'MO',
      next_mo_number: String(s.next_mo_number ?? 1),
    });
  }, [settings.data]);

  const handleSave = async () => {
    if (!form) return;
    const next = Number(form.next_mo_number);
    if (!Number.isInteger(next) || next < 1) {
      toast.error('The next order number must be a whole number from 1');
      return;
    }
    const input: ManufacturingSettingsInput = {
      auto_reserve_materials: form.auto_reserve_materials,
      auto_create_work_orders: form.auto_create_work_orders,
      allow_overproduction: form.allow_overproduction,
      mo_numbering_prefix: form.mo_numbering_prefix.trim() || 'MO',
      next_mo_number: next,
      ...(form.default_location_src ? { default_location_src: form.default_location_src } : {}),
      ...(form.default_location_dest ? { default_location_dest: form.default_location_dest } : {}),
    };
    try {
      await updateMut.mutateAsync(input);
      toast.success('Manufacturing settings saved');
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const toggle = (key: 'auto_reserve_materials' | 'auto_create_work_orders' | 'allow_overproduction', label: string, help: string) => (
    <div className="flex items-center justify-between gap-4">
      <div>
        <Label htmlFor={`mrp-${key}`} className="text-sm font-medium">{label}</Label>
        <p className="text-xs text-muted-foreground">{help}</p>
      </div>
      <Switch id={`mrp-${key}`} checked={form?.[key] ?? false} disabled={!editable}
        onCheckedChange={(v: boolean) => setForm((f) => (f ? { ...f, [key]: v } : f))} />
    </div>
  );

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Manufacturing Settings"
        description="Defaults for the company selected in the switcher."
        breadcrumbs={[{ label: 'Manufacturing', href: '/manufacturing' }, { label: 'Settings' }]}
      />

      {settings.isLoading && <p className="text-sm text-muted-foreground">Loading settings...</p>}
      {settings.isError && <p className="text-sm text-destructive">{errorMessage(settings.error)}</p>}

      {form && (
        <div className="max-w-2xl space-y-6 rounded-lg border bg-card p-6">
          {settings.data && !settings.data.own && (
            <p className="rounded-md bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
              This company uses the shared defaults. Saving gives it its own settings.
            </p>
          )}
          <div className="space-y-5">
            {toggle('auto_reserve_materials', 'Reserve components on confirm', 'Confirming an order reserves its components in stock.')}
            {toggle('auto_create_work_orders', 'Create work orders on confirm', "Confirming an order creates a work order for each of its BoM's operations.")}
            {toggle('allow_overproduction', 'Allow overproduction', 'Let production record more than the quantity ordered.')}
          </div>

          <div className="space-y-4 border-t pt-5">
            <h3 className="text-sm font-semibold text-foreground">Numbering</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="mo-prefix">Order number prefix</Label>
                <Input id="mo-prefix" maxLength={20} value={form.mo_numbering_prefix} disabled={!editable}
                  onChange={(e) => setForm({ ...form, mo_numbering_prefix: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="mo-next">Next order number</Label>
                <Input id="mo-next" type="number" min={1} step={1} value={form.next_mo_number} disabled={!editable}
                  onChange={(e) => setForm({ ...form, next_mo_number: e.target.value })} />
                <p className="text-xs text-muted-foreground">
                  Next: {(form.mo_numbering_prefix.trim() || 'MO')}{String(Number(form.next_mo_number) || 1).padStart(5, '0')}
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-4 border-t pt-5">
            <h3 className="text-sm font-semibold text-foreground">Default locations</h3>
            <p className="text-xs text-muted-foreground">Leave empty to use the warehouse's stock location.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="mrp-src">Components from</Label>
                <EntityPicker id="mrp-src" type="location" value={form.default_location_src} placeholder="Warehouse stock"
                  disabled={!editable} onChange={(id) => setForm({ ...form, default_location_src: id })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="mrp-dest">Finished products to</Label>
                <EntityPicker id="mrp-dest" type="location" value={form.default_location_dest} placeholder="Warehouse stock"
                  disabled={!editable} onChange={(id) => setForm({ ...form, default_location_dest: id })} />
              </div>
            </div>
          </div>

          {editable && (
            <div className="flex justify-end pt-2">
              <Button onClick={() => { void handleSave(); }} disabled={updateMut.isPending}>
                <Save className="mr-2 h-4 w-4" />
                {updateMut.isPending ? 'Saving...' : 'Save settings'}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
