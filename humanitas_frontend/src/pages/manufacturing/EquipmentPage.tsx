import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Plus, Search, Settings2, Trash2, Wrench } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { LoadMore } from '@/components/platform/InfiniteList';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import { CompanyBranchSelect } from '@/components/platform/CompanyBranchSelect';
import { DateInput } from '@/components/ui/date-input';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import {
  useEquipment,
  useEquipmentDetail,
  useCreateEquipment,
  useUpdateEquipment,
  useDeleteEquipment,
  useAddSparePart,
  useRemoveSparePart,
  useReportMachineDown,
  type Equipment,
  type EquipmentInput,
  type MachineDownPriority,
  type SparePart,
} from '@/hooks/useManufacturing';

const ALL = '__all__';

const STATUS_BADGE: Record<Equipment['status'], { label: string; variant: 'success-surface' | 'warning-surface' | 'destructive-surface' | 'secondary' }> = {
  operational: { label: 'Operational', variant: 'success-surface' },
  maintenance: { label: 'Maintenance', variant: 'warning-surface' },
  broken: { label: 'Broken', variant: 'destructive-surface' },
  retired: { label: 'Retired', variant: 'secondary' },
};

const CATEGORY_LABELS: Record<Equipment['category'], string> = {
  machine: 'Machine',
  tool: 'Tool',
  vehicle: 'Vehicle',
  fixture: 'Fixture',
  other: 'Other',
};

const CRITICALITY_LABELS: Record<Equipment['criticality'], string> = {
  critical: 'Critical',
  important: 'Important',
  normal: 'Normal',
  low: 'Low',
};

export default function EquipmentPage() {
  const { hasPermission } = useAuth();
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>(ALL);
  const [categoryFilter, setCategoryFilter] = useState<string>(ALL);
  const [editing, setEditing] = useState<Equipment | 'new' | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters: Record<string, string | number | boolean | null | undefined> = {
    search: term || undefined,
    status: statusFilter !== ALL ? statusFilter : undefined,
    category: categoryFilter !== ALL ? categoryFilter : undefined,
  };
  const equipment = useEquipment(filters);

  useShortcuts([
    { keys: '/', description: 'Search equipment', group: 'Manufacturing', run: () => searchRef.current?.focus() },
    ...(hasPermission('create_equipment')
      ? [{ keys: 'n', description: 'New equipment', group: 'Manufacturing', run: () => setEditing('new') }]
      : []),
  ]);

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Equipment"
        description="Track machines, tools, vehicles and fixtures on the shop floor."
        breadcrumbs={[{ label: 'Manufacturing', href: '/manufacturing' }, { label: 'Equipment' }]}
        actions={
          hasPermission('create_equipment') ? (
            <Button onClick={() => setEditing('new')} title={shortcutHint('New equipment', 'n')}>
              <Plus className="mr-2 h-4 w-4" /> New equipment
            </Button>
          ) : undefined
        }
      />
      <ActiveScopeBanner />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input ref={searchRef} className="pl-8" placeholder="Search equipment" aria-label="Search equipment"
            title={shortcutHint('Search', '/')} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-40" aria-label="Status"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All statuses</SelectItem>
            <SelectItem value="operational">Operational</SelectItem>
            <SelectItem value="maintenance">Maintenance</SelectItem>
            <SelectItem value="broken">Broken</SelectItem>
            <SelectItem value="retired">Retired</SelectItem>
          </SelectContent>
        </Select>
        <Select value={categoryFilter} onValueChange={setCategoryFilter}>
          <SelectTrigger className="w-36" aria-label="Category"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All types</SelectItem>
            <SelectItem value="machine">Machine</SelectItem>
            <SelectItem value="tool">Tool</SelectItem>
            <SelectItem value="vehicle">Vehicle</SelectItem>
            <SelectItem value="fixture">Fixture</SelectItem>
            <SelectItem value="other">Other</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Code</TableHead>
              <TableHead>Name</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Criticality</TableHead>
              <TableHead>Work Center</TableHead>
              <TableHead>Serial #</TableHead>
              <TableHead>Created</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {equipment.rows.map((eq) => {
              const badge = STATUS_BADGE[eq.status];
              return (
                <TableRow key={eq.id} className="erp-table-row cursor-pointer" tabIndex={0}
                  onClick={() => setDetailId(eq.id)}
                  onKeyDown={(e) => e.key === 'Enter' && setDetailId(eq.id)}>
                  <TableCell className="font-mono text-xs">{eq.code}</TableCell>
                  <TableCell className="font-medium">{eq.name}</TableCell>
                  <TableCell>{CATEGORY_LABELS[eq.category]}</TableCell>
                  <TableCell><Badge variant={badge.variant}>{badge.label}</Badge></TableCell>
                  <TableCell>{CRITICALITY_LABELS[eq.criticality]}</TableCell>
                  <TableCell>{eq.work_center_name ?? '—'}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{eq.serial_number ?? '—'}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{eq.created_at.slice(0, 10)}</TableCell>
                </TableRow>
              );
            })}
            {!equipment.rows.length && (
              <TableRow>
                <TableCell colSpan={8} className="py-12 text-center text-sm text-muted-foreground">
                  {equipment.isLoading ? 'Loading...' : (
                    <div className="flex flex-col items-center gap-2">
                      <Settings2 className="h-8 w-8 opacity-40" />
                      No equipment found.
                    </div>
                  )}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <LoadMore hasNextPage={equipment.hasNextPage} isFetchingNextPage={equipment.isFetchingNextPage}
        fetchNextPage={equipment.fetchNextPage} loaded={equipment.rows.length} total={equipment.total} noun="equipment" />

      {/* Create / Edit Dialog */}
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing === 'new' ? 'New equipment' : 'Edit equipment'}</DialogTitle>
            <DialogDescription>{editing === 'new' ? 'Register a new piece of equipment.' : 'Update equipment details.'}</DialogDescription>
          </DialogHeader>
          {editing && (
            <EquipmentForm
              initial={editing === 'new' ? undefined : editing}
              onDone={() => setEditing(null)}
              onCancel={() => setEditing(null)}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Detail Dialog */}
      {detailId && (
        <EquipmentDetailDialog
          id={detailId}
          onClose={() => setDetailId(null)}
          onEdit={(eq) => { setDetailId(null); setEditing(eq); }}
        />
      )}
    </div>
  );
}

function EquipmentForm({ initial, onDone, onCancel }: { initial?: Equipment; onDone: () => void; onCancel: () => void }) {
  const create = useCreateEquipment();
  const update = useUpdateEquipment();
  const [form, setForm] = useState({
    name: initial?.name ?? '',
    code: initial?.code ?? '',
    category: initial?.category ?? ('machine' as Equipment['category']),
    status: initial?.status ?? ('operational' as Equipment['status']),
    criticality: initial?.criticality ?? ('normal' as Equipment['criticality']),
    work_center_id: initial?.work_center_id ?? '',
    serial_number: initial?.serial_number ?? '',
    model: initial?.model ?? '',
    manufacturer: initial?.manufacturer ?? '',
    purchase_date: initial?.purchase_date?.slice(0, 10) ?? '',
    warranty_expiry: initial?.warranty_expiry?.slice(0, 10) ?? '',
    location: initial?.location ?? '',
    notes: initial?.notes ?? '',
    company_id: initial?.company_id ?? null as string | null,
    branch_id: initial?.branch_id ?? null as string | null,
  });
  const saving = create.isPending || update.isPending;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const body: EquipmentInput = {
      name: form.name.trim(),
      code: form.code.trim(),
      category: form.category,
      status: form.status,
      criticality: form.criticality,
      work_center_id: form.work_center_id || undefined,
      serial_number: form.serial_number || undefined,
      model: form.model || undefined,
      manufacturer: form.manufacturer || undefined,
      purchase_date: form.purchase_date || undefined,
      warranty_expiry: form.warranty_expiry || undefined,
      location: form.location || undefined,
      notes: form.notes || undefined,
    };
    try {
      if (initial) {
        await update.mutateAsync({ id: initial.id, ...body });
        toast.success('Equipment updated');
      } else {
        await create.mutateAsync(body);
        toast.success('Equipment created');
      }
      onDone();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="eq-name">Name</Label>
          <Input id="eq-name" required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="eq-code">Code</Label>
          <Input id="eq-code" required value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))} placeholder="EQ-001" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="eq-category">Type</Label>
          <Select value={form.category} onValueChange={(v) => setForm((f) => ({ ...f, category: v as Equipment['category'] }))}>
            <SelectTrigger id="eq-category"><SelectValue /></SelectTrigger>
            <SelectContent>
              {Object.entries(CATEGORY_LABELS).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="eq-status">Status</Label>
          <Select value={form.status} onValueChange={(v) => setForm((f) => ({ ...f, status: v as Equipment['status'] }))}>
            <SelectTrigger id="eq-status"><SelectValue /></SelectTrigger>
            <SelectContent>
              {Object.entries(STATUS_BADGE).map(([k, { label }]) => <SelectItem key={k} value={k}>{label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="eq-crit">Criticality</Label>
          <Select value={form.criticality} onValueChange={(v) => setForm((f) => ({ ...f, criticality: v as Equipment['criticality'] }))}>
            <SelectTrigger id="eq-crit"><SelectValue /></SelectTrigger>
            <SelectContent>
              {Object.entries(CRITICALITY_LABELS).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="eq-wc">Work Center ID</Label>
          <Input id="eq-wc" value={form.work_center_id} onChange={(e) => setForm((f) => ({ ...f, work_center_id: e.target.value }))} placeholder="Optional" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="eq-serial">Serial Number</Label>
          <Input id="eq-serial" value={form.serial_number} onChange={(e) => setForm((f) => ({ ...f, serial_number: e.target.value }))} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="eq-model">Model</Label>
          <Input id="eq-model" value={form.model} onChange={(e) => setForm((f) => ({ ...f, model: e.target.value }))} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="eq-mfr">Manufacturer</Label>
          <Input id="eq-mfr" value={form.manufacturer} onChange={(e) => setForm((f) => ({ ...f, manufacturer: e.target.value }))} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="eq-purchase">Purchase Date</Label>
          <DateInput id="eq-purchase" value={form.purchase_date} onChange={(e) => setForm((f) => ({ ...f, purchase_date: e.target.value }))} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="eq-warranty">Warranty Expiry</Label>
          <DateInput id="eq-warranty" value={form.warranty_expiry} onChange={(e) => setForm((f) => ({ ...f, warranty_expiry: e.target.value }))} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="eq-location">Location</Label>
          <Input id="eq-location" value={form.location} onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))} />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="eq-notes">Notes</Label>
        <Textarea id="eq-notes" rows={3} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />
      </div>
      {!initial && (
        <CompanyBranchSelect
          companyId={form.company_id}
          onCompanyChange={(id) => setForm((f) => ({ ...f, company_id: id }))}
          branchId={form.branch_id}
          onBranchChange={(id) => setForm((f) => ({ ...f, branch_id: id }))}
          showBranch
        />
      )}
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={saving}>{saving ? 'Saving...' : initial ? 'Save changes' : 'Create'}</Button>
      </div>
    </form>
  );
}

function EquipmentDetailDialog({ id, onClose, onEdit }: { id: string; onClose: () => void; onEdit: (eq: Equipment) => void }) {
  const { hasPermission } = useAuth();
  const { data: eq } = useEquipmentDetail(id);
  const deleteMut = useDeleteEquipment();
  const addPart = useAddSparePart();
  const removePart = useRemoveSparePart();
  const [addingPart, setAddingPart] = useState(false);
  const [partForm, setPartForm] = useState({ product_id: '', min_quantity: 1 });
  const [reportDownOpen, setReportDownOpen] = useState(false);

  const handleDelete = async () => {
    if (!confirm('Delete this equipment?')) return;
    try {
      await deleteMut.mutateAsync(id);
      toast.success('Equipment deleted');
      onClose();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const handleAddPart = async () => {
    if (!partForm.product_id) return;
    try {
      await addPart.mutateAsync({ equipment_id: id, product_id: partForm.product_id, min_quantity: partForm.min_quantity });
      toast.success('Spare part added');
      setAddingPart(false);
      setPartForm({ product_id: '', min_quantity: 1 });
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const handleRemovePart = async (partId: string) => {
    try {
      await removePart.mutateAsync(partId);
      toast.success('Spare part removed');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  if (!eq) return null;

  const badge = STATUS_BADGE[eq.status];

  return (
    <>
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Wrench className="h-5 w-5" />
            {eq.name}
            <Badge variant={badge.variant} className="ml-2">{badge.label}</Badge>
          </DialogTitle>
        </DialogHeader>
        <div className="grid gap-3 text-sm sm:grid-cols-2">
          <div><span className="text-muted-foreground">Code:</span> {eq.code}</div>
          <div><span className="text-muted-foreground">Type:</span> {CATEGORY_LABELS[eq.category]}</div>
          <div><span className="text-muted-foreground">Criticality:</span> {CRITICALITY_LABELS[eq.criticality]}</div>
          <div><span className="text-muted-foreground">Work Center:</span> {eq.work_center_name ?? '—'}</div>
          <div><span className="text-muted-foreground">Serial #:</span> {eq.serial_number ?? '—'}</div>
          <div><span className="text-muted-foreground">Model:</span> {eq.model ?? '—'}</div>
          <div><span className="text-muted-foreground">Manufacturer:</span> {eq.manufacturer ?? '—'}</div>
          <div><span className="text-muted-foreground">Purchase Date:</span> {eq.purchase_date?.slice(0, 10) ?? '—'}</div>
          <div><span className="text-muted-foreground">Warranty:</span> {eq.warranty_expiry?.slice(0, 10) ?? '—'}</div>
          <div><span className="text-muted-foreground">Location:</span> {eq.location ?? '—'}</div>
          {eq.notes && <div className="sm:col-span-2"><span className="text-muted-foreground">Notes:</span> {eq.notes}</div>}
        </div>

        <div className="mt-4">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-medium">Spare Parts</h4>
            {hasPermission('edit_equipment') && (
              <Button size="sm" variant="outline" onClick={() => setAddingPart(true)} aria-label="Add spare part">
                <Plus className="mr-1 h-3 w-3" /> Add
              </Button>
            )}
          </div>
          {eq.spare_parts && eq.spare_parts.length > 0 ? (
            <Table className="mt-2">
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Product</TableHead>
                  <TableHead className="text-right">Min Qty</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {eq.spare_parts.map((sp: SparePart) => (
                  <TableRow key={sp.id} className="erp-table-row">
                    <TableCell>{sp.product_name ?? sp.product_id}</TableCell>
                    <TableCell className="text-right tabular-nums">{sp.min_quantity}</TableCell>
                    <TableCell className="text-right">
                      {hasPermission('edit_equipment') && (
                        <Button size="sm" variant="ghost" onClick={() => handleRemovePart(sp.id)} aria-label="Remove spare part">
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">No spare parts registered.</p>
          )}
        </div>

        {addingPart && (
          <div className="mt-2 flex items-end gap-2 rounded border p-3">
            <div className="flex-1 space-y-1.5">
              <Label htmlFor="sp-product">Product ID</Label>
              <Input id="sp-product" value={partForm.product_id} onChange={(e) => setPartForm((f) => ({ ...f, product_id: e.target.value }))} placeholder="Product UUID" />
            </div>
            <div className="w-24 space-y-1.5">
              <Label htmlFor="sp-qty">Min Qty</Label>
              <Input id="sp-qty" type="number" min={0} value={partForm.min_quantity} onChange={(e) => setPartForm((f) => ({ ...f, min_quantity: Number(e.target.value) }))} />
            </div>
            <Button size="sm" onClick={handleAddPart} disabled={addPart.isPending}>Add</Button>
            <Button size="sm" variant="outline" onClick={() => setAddingPart(false)}>Cancel</Button>
          </div>
        )}

        <DialogFooter className="mt-4">
          {hasPermission('report_equipment_down') && (
            <Button
              variant="outline"
              className="text-destructive"
              onClick={() => setReportDownOpen(true)}
              disabled={eq.status === 'broken' || eq.status === 'maintenance'}
              aria-label="Report equipment down"
              title={
                eq.status === 'broken' ? 'Equipment is already broken' :
                eq.status === 'maintenance' ? 'Equipment is already in maintenance' :
                'Report equipment down'
              }
            >
              <AlertTriangle className="mr-2 h-4 w-4" /> Report Down
            </Button>
          )}
          {hasPermission('edit_equipment') && (
            <Button variant="outline" onClick={() => onEdit(eq)}>Edit</Button>
          )}
          {hasPermission('delete_equipment') && (
            <Button variant="destructive" onClick={handleDelete} disabled={deleteMut.isPending}>
              {deleteMut.isPending ? 'Deleting...' : 'Delete'}
            </Button>
          )}
          <Button variant="outline" onClick={onClose}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    {reportDownOpen && (
      <ReportDownDialog
        equipmentId={eq.id}
        equipmentName={eq.name}
        onClose={() => setReportDownOpen(false)}
      />
    )}
    </>
  );
}

const PRIORITY_LABELS: Record<MachineDownPriority, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  critical: 'Critical',
};

function ReportDownDialog({ equipmentId, equipmentName, onClose }: {
  equipmentId: string;
  equipmentName: string;
  onClose: () => void;
}) {
  const reportDown = useReportMachineDown();
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<MachineDownPriority>('high');

  const submit = () => {
    const trimmed = description.trim();
    if (!trimmed) {
      toast.error('Please describe the issue');
      return;
    }
    reportDown.mutate(
      { id: equipmentId, input: { description: trimmed, priority } },
      {
        onSuccess: () => {
          toast.success('Machine down reported');
          onClose();
        },
        onError: (e) => toast.error(errorMessage(e)),
      },
    );
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-destructive" />
            Report Machine Down
          </DialogTitle>
          <DialogDescription>
            Report that <span className="font-medium">{equipmentName}</span> is down or malfunctioning.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="rd-equipment">Equipment</Label>
            <Input id="rd-equipment" value={equipmentName} readOnly className="bg-muted" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rd-description">Description</Label>
            <Textarea
              id="rd-description"
              required
              maxLength={1000}
              rows={4}
              placeholder="Describe the issue..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              autoFocus
            />
            <p className="text-xs text-muted-foreground">{description.length}/1000</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rd-priority">Priority</Label>
            <Select value={priority} onValueChange={(v) => setPriority(v as MachineDownPriority)}>
              <SelectTrigger id="rd-priority"><SelectValue /></SelectTrigger>
              <SelectContent>
                {Object.entries(PRIORITY_LABELS).map(([k, l]) => (
                  <SelectItem key={k} value={k}>{l}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={reportDown.isPending}>
            {reportDown.isPending ? 'Submitting...' : 'Submit Report'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
