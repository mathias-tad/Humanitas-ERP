import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DateInput } from '@/components/ui/date-input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { EntityPicker } from '@/components/platform/EntityPicker';
import { CompanyBranchSelect } from '@/components/platform/CompanyBranchSelect';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import {
  MO_PRIORITY_LABELS,
  useBomsByProduct,
  useCreateManufacturingOrder,
  useManufacturingOrder,
  useUpdateManufacturingOrder,
  type MOInput,
  type MOPriority,
} from '@/hooks/useManufacturing';

const NO_BOM = '__none__';

interface FormState {
  product_id: string | null;
  product_label: string | null;
  bom_id: string;
  quantity: string;
  date_planned: string;
  date_deadline: string;
  priority: MOPriority;
  origin: string;
  notes: string;
  location_src_id: string | null;
  location_src_label: string | null;
  location_dest_id: string | null;
  location_dest_label: string | null;
  company_id: string | null | undefined;
  branch_id: string | null | undefined;
}

const EMPTY: FormState = {
  product_id: null,
  product_label: null,
  bom_id: NO_BOM,
  quantity: '1',
  date_planned: new Date().toISOString().slice(0, 10),
  date_deadline: '',
  priority: 'normal',
  origin: '',
  notes: '',
  location_src_id: null,
  location_src_label: null,
  location_dest_id: null,
  location_dest_label: null,
  company_id: undefined,
  branch_id: undefined,
};

/** New and edit form of a manufacturing order. A saved order can change only while it is a draft. */
export default function ManufacturingOrderFormPage() {
  const { id } = useParams<{ id: string }>();
  const [params] = useSearchParams();
  const isNew = !id;
  const navigate = useNavigate();
  const existing = useManufacturingOrder(id);
  const create = useCreateManufacturingOrder();
  const update = useUpdateManufacturingOrder();
  const [form, setForm] = useState<FormState>(() => ({ ...EMPTY, product_id: params.get('product_id') }));
  const [loaded, setLoaded] = useState(isNew);
  const boms = useBomsByProduct(form.product_id ?? undefined);
  const bomOptions = (boms.data?.data ?? []).filter((b) => b.active);

  useEffect(() => {
    const mo = existing.data;
    if (!mo || loaded) return;
    setForm({
      product_id: mo.product_id,
      product_label: mo.product_name,
      bom_id: mo.bom_id ?? NO_BOM,
      quantity: String(Number(mo.quantity)),
      date_planned: mo.date_planned?.slice(0, 10) ?? '',
      date_deadline: mo.date_deadline?.slice(0, 10) ?? '',
      priority: mo.priority,
      origin: mo.origin ?? '',
      notes: mo.notes ?? '',
      location_src_id: mo.location_src_id,
      location_src_label: mo.location_src_name ?? null,
      location_dest_id: mo.location_dest_id,
      location_dest_label: mo.location_dest_name ?? null,
      company_id: mo.company_id,
      branch_id: mo.branch_id,
    });
    setLoaded(true);
  }, [existing.data, loaded]);

  // A new order takes the product's current BoM, as Odoo does.
  useEffect(() => {
    if (!isNew || !form.product_id || form.bom_id !== NO_BOM || !bomOptions.length) return;
    const current = bomOptions.find((b) => b.is_current) ?? bomOptions[0];
    setForm((f) => ({ ...f, bom_id: current.id }));
  }, [isNew, form.product_id, form.bom_id, bomOptions]);

  const saving = create.isPending || update.isPending;

  const save = async () => {
    const quantity = Number(form.quantity);
    if (isNew && !form.product_id) { toast.error('Choose the product to make'); return; }
    if (!(quantity > 0)) { toast.error('Enter the quantity to produce'); return; }
    const common: MOInput = {
      quantity,
      priority: form.priority,
      ...(form.date_planned ? { date_planned: form.date_planned } : {}),
      ...(form.date_deadline ? { date_deadline: form.date_deadline } : {}),
      ...(form.origin.trim() ? { origin: form.origin.trim() } : {}),
      ...(form.notes.trim() ? { notes: form.notes.trim() } : {}),
    };
    // Empty means the default (Manufacturing Settings, else the warehouse stock); on edit, clearing resets it.
    const locations: MOInput = isNew
      ? {
          ...(form.location_src_id ? { location_src_id: form.location_src_id } : {}),
          ...(form.location_dest_id ? { location_dest_id: form.location_dest_id } : {}),
        }
      : { location_src_id: form.location_src_id, location_dest_id: form.location_dest_id };
    try {
      if (isNew) {
        const created = await create.mutateAsync({
          ...common,
          ...locations,
          product_id: form.product_id!,
          ...(form.bom_id !== NO_BOM ? { bom_id: form.bom_id } : {}),
          ...(form.company_id !== undefined ? { company_id: form.company_id } : {}),
          ...(form.branch_id !== undefined ? { branch_id: form.branch_id } : {}),
        });
        toast.success(`${created.name} created`);
        navigate(`/manufacturing/orders/${created.id}`, { replace: true });
      } else {
        await update.mutateAsync({ id, input: { ...common, ...locations } });
        toast.success('Order saved');
        navigate(`/manufacturing/orders/${id}`);
      }
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  useShortcuts([{ keys: 'mod+s', allowInInputs: true, description: 'Save the order', group: 'Manufacturing', run: () => { void save(); } }]);

  if (!isNew && existing.isLoading) {
    return (
      <div className="flex items-center justify-center p-12">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );
  }
  if (!isNew && !existing.data) {
    return <div className="p-6 text-center text-sm text-muted-foreground">Manufacturing order not found.</div>;
  }
  if (!isNew && existing.data && existing.data.state !== 'draft') {
    return (
      <div className="p-6 text-center text-sm text-muted-foreground">
        Only draft orders can be edited. {existing.data.name} is {existing.data.state}.
      </div>
    );
  }

  const title = isNew ? 'New manufacturing order' : `Edit ${existing.data?.name ?? ''}`;

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title={title}
        breadcrumbs={[
          { label: 'Manufacturing', href: '/manufacturing' },
          { label: 'Orders', href: '/manufacturing/orders' },
          { label: isNew ? 'New' : existing.data?.name ?? '' },
        ]}
        actions={
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => navigate(isNew ? '/manufacturing/orders' : `/manufacturing/orders/${id}`)}>Discard</Button>
            <Button onClick={() => { void save(); }} disabled={saving} title={shortcutHint('Save', 'mod+s')}>{saving ? 'Saving...' : 'Save'}</Button>
          </div>
        }
      />

      <div className="grid max-w-4xl gap-6 rounded-lg border p-6 md:grid-cols-2">
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="mo-product">Product</Label>
            <EntityPicker
              id="mo-product"
              type="product"
              value={form.product_id}
              valueLabel={form.product_label}
              disabled={!isNew}
              placeholder="Choose the product to make"
              onChange={(pid) => setForm((f) => ({ ...f, product_id: pid, product_label: null, bom_id: NO_BOM }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mo-bom">Bill of materials</Label>
            <Select value={form.bom_id} disabled={!isNew || !form.product_id}
              onValueChange={(v) => setForm((f) => ({ ...f, bom_id: v }))}>
              <SelectTrigger id="mo-bom"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_BOM}>{bomOptions.length ? 'None' : 'No bill of materials for this product'}</SelectItem>
                {bomOptions.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.reference || `Version ${b.version}`} · {Number(b.quantity).toLocaleString()} {b.uom_name ?? ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {isNew && form.product_id && !boms.isLoading && !bomOptions.length && (
              <p className="text-xs text-muted-foreground">Without a bill of materials the order consumes no components.</p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mo-qty">Quantity to produce</Label>
            <Input id="mo-qty" type="number" min="0" step="any" value={form.quantity}
              onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))} />
          </div>
          {isNew && (
            <CompanyBranchSelect
              companyId={form.company_id}
              onCompanyChange={(cid) => setForm((f) => ({ ...f, company_id: cid }))}
              branchId={form.branch_id}
              onBranchChange={(bid) => setForm((f) => ({ ...f, branch_id: bid }))}
              showBranch
              idPrefix="mo"
            />
          )}
        </div>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="mo-planned">Scheduled date</Label>
              <DateInput id="mo-planned" value={form.date_planned}
                onChange={(e) => setForm((f) => ({ ...f, date_planned: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mo-deadline">Deadline</Label>
              <DateInput id="mo-deadline" value={form.date_deadline}
                onChange={(e) => setForm((f) => ({ ...f, date_deadline: e.target.value }))} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mo-priority">Priority</Label>
            <Select value={form.priority} onValueChange={(v) => setForm((f) => ({ ...f, priority: v as MOPriority }))}>
              <SelectTrigger id="mo-priority"><SelectValue /></SelectTrigger>
              <SelectContent>
                {(Object.keys(MO_PRIORITY_LABELS) as MOPriority[]).map((p) => <SelectItem key={p} value={p}>{MO_PRIORITY_LABELS[p]}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mo-src">Components location</Label>
            <EntityPicker id="mo-src" type="location" value={form.location_src_id} valueLabel={form.location_src_label} allowClear
              placeholder="Default (Manufacturing Settings, else warehouse stock)"
              onChange={(lid) => setForm((f) => ({ ...f, location_src_id: lid, location_src_label: null }))} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mo-dest">Finished products location</Label>
            <EntityPicker id="mo-dest" type="location" value={form.location_dest_id} valueLabel={form.location_dest_label} allowClear
              placeholder="Default (Manufacturing Settings, else warehouse stock)"
              onChange={(lid) => setForm((f) => ({ ...f, location_dest_id: lid, location_dest_label: null }))} />
            <p className="text-xs text-muted-foreground">Inventory putaway rules still apply: a product with a rule goes to its shelf.</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mo-origin">Source document</Label>
            <Input id="mo-origin" value={form.origin} placeholder="e.g. SO0042"
              onChange={(e) => setForm((f) => ({ ...f, origin: e.target.value }))} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mo-notes">Notes</Label>
            <Textarea id="mo-notes" rows={3} value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />
          </div>
        </div>
      </div>
    </div>
  );
}
