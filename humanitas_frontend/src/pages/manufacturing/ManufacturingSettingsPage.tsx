import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { errorMessage } from '@/lib/errors';
import {
  useManufacturingSettings,
  useUpdateManufacturingSettings,
  type ManufacturingSettings,
} from '@/hooks/useManufacturing';

export default function ManufacturingSettingsPage() {
  const settings = useManufacturingSettings();
  const updateMut = useUpdateManufacturingSettings();
  const [form, setForm] = useState<Partial<ManufacturingSettings>>({});

  useEffect(() => {
    if (settings.data) setForm(settings.data);
  }, [settings.data]);

  const handleSave = async () => {
    try {
      await updateMut.mutateAsync(form);
      toast.success('Manufacturing settings saved');
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Manufacturing Settings"
        description="Configure defaults for the manufacturing module."
        breadcrumbs={[{ label: 'Manufacturing', href: '/manufacturing' }, { label: 'Settings' }]}
      />

      {settings.isLoading && <p className="text-sm text-muted-foreground">Loading settings...</p>}
      {settings.isError && <p className="text-sm text-destructive">Settings could not be loaded.</p>}

      {settings.data && (
        <div className="max-w-2xl rounded-lg border bg-card p-6 space-y-6">
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <Label className="text-sm font-medium">Auto-confirm manufacturing orders</Label>
                <p className="text-xs text-muted-foreground">New manufacturing orders are automatically confirmed when created.</p>
              </div>
              <Switch checked={form.auto_confirm_mo ?? false}
                onCheckedChange={(v) => setForm((f) => ({ ...f, auto_confirm_mo: v }))} />
            </div>

            <div className="flex items-center justify-between">
              <div>
                <Label className="text-sm font-medium">Auto-create work orders</Label>
                <p className="text-xs text-muted-foreground">Automatically create work orders from BoM operations when an MO is confirmed.</p>
              </div>
              <Switch checked={form.auto_create_work_orders ?? false}
                onCheckedChange={(v) => setForm((f) => ({ ...f, auto_create_work_orders: v }))} />
            </div>

            <div className="flex items-center justify-between">
              <div>
                <Label className="text-sm font-medium">Enable quality checks</Label>
                <p className="text-xs text-muted-foreground">Quality control checks are triggered during production based on control points.</p>
              </div>
              <Switch checked={form.quality_checks_enabled ?? false}
                onCheckedChange={(v) => setForm((f) => ({ ...f, quality_checks_enabled: v }))} />
            </div>
          </div>

          <div className="border-t pt-5 space-y-4">
            <h3 className="text-sm font-semibold text-foreground">Default Locations</h3>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="default-wc">Default work center ID</Label>
                <Input id="default-wc" placeholder="Leave empty for none"
                  value={form.default_work_center_id ?? ''}
                  onChange={(e) => setForm((f) => ({ ...f, default_work_center_id: e.target.value || null }))} />
              </div>

              <div>
                <Label htmlFor="production-loc">Production location ID</Label>
                <Input id="production-loc" placeholder="Production location"
                  value={form.production_location_id ?? ''}
                  onChange={(e) => setForm((f) => ({ ...f, production_location_id: e.target.value || null }))} />
              </div>

              <div>
                <Label htmlFor="scrap-loc">Scrap location ID</Label>
                <Input id="scrap-loc" placeholder="Scrap location"
                  value={form.scrap_location_id ?? ''}
                  onChange={(e) => setForm((f) => ({ ...f, scrap_location_id: e.target.value || null }))} />
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <Button onClick={handleSave} disabled={updateMut.isPending}>
              <Save className="mr-2 h-4 w-4" />
              {updateMut.isPending ? 'Saving...' : 'Save settings'}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
