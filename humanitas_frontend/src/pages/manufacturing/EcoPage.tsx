import { useEffect, useRef, useState } from 'react';
import { FileText, Plus, Search } from 'lucide-react';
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
import { DateInput } from '@/components/ui/date-input';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import {
  useEcos,
  useEco,
  useCreateEco,
  useUpdateEco,
  useAddEcoLine,
  type Eco,
  type EcoInput,
  type EcoLine,
} from '@/hooks/useManufacturing';

const ALL = '__all__';

const STATE_BADGE: Record<Eco['state'], { label: string; variant: 'secondary' | 'info-surface' | 'warning-surface' | 'success-surface' | 'destructive-surface' }> = {
  draft: { label: 'Draft', variant: 'secondary' },
  in_review: { label: 'In Review', variant: 'info-surface' },
  approved: { label: 'Approved', variant: 'success-surface' },
  in_progress: { label: 'In Progress', variant: 'warning-surface' },
  done: { label: 'Done', variant: 'success-surface' },
  cancelled: { label: 'Cancelled', variant: 'destructive-surface' },
};

const PRIORITY_BADGE: Record<Eco['priority'], { label: string; variant: 'secondary' | 'info-surface' | 'warning-surface' | 'destructive-surface' }> = {
  low: { label: 'Low', variant: 'secondary' },
  normal: { label: 'Normal', variant: 'info-surface' },
  high: { label: 'High', variant: 'warning-surface' },
  urgent: { label: 'Urgent', variant: 'destructive-surface' },
};

const TYPE_LABELS: Record<Eco['eco_type'], string> = {
  bom_change: 'BoM Change',
  routing_change: 'Routing Change',
  product_change: 'Product Change',
  process_change: 'Process Change',
  other: 'Other',
};

const CHANGE_TYPE_LABELS: Record<EcoLine['change_type'], string> = {
  add_line: 'Add Line',
  remove_line: 'Remove Line',
  modify_line: 'Modify Line',
  change_field: 'Change Field',
  add_step: 'Add Step',
  remove_step: 'Remove Step',
  modify_step: 'Modify Step',
};

export default function EcoPage() {
  const { hasPermission } = useAuth();
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [stateFilter, setStateFilter] = useState<string>(ALL);
  const [creating, setCreating] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters: Record<string, string | number | boolean | null | undefined> = {
    search: term || undefined,
    state: stateFilter !== ALL ? stateFilter : undefined,
  };
  const ecos = useEcos(filters);

  useShortcuts([
    { keys: '/', description: 'Search ECOs', group: 'Manufacturing', run: () => searchRef.current?.focus() },
    ...(hasPermission('create_ecos')
      ? [{ keys: 'n', description: 'New ECO', group: 'Manufacturing', run: () => setCreating(true) }]
      : []),
  ]);

  const [form, setForm] = useState<Partial<EcoInput>>({ priority: 'normal', eco_type: 'bom_change' });
  const createMut = useCreateEco();

  const handleCreate = async () => {
    if (!form.title) return;
    try {
      await createMut.mutateAsync(form as EcoInput);
      toast.success('ECO created');
      setCreating(false);
      setForm({ priority: 'normal', eco_type: 'bom_change' });
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Engineering Change Orders"
        description="Track and manage changes to BoMs, routings and products."
        breadcrumbs={[{ label: 'Manufacturing', href: '/manufacturing' }, { label: 'ECOs' }]}
        actions={
          hasPermission('create_ecos') ? (
            <Button onClick={() => setCreating(true)} title={shortcutHint('New ECO', 'n')}>
              <Plus className="mr-2 h-4 w-4" /> New ECO
            </Button>
          ) : undefined
        }
      />
      <ActiveScopeBanner />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input ref={searchRef} className="pl-8" placeholder="Search ECOs" aria-label="Search ECOs"
            title={shortcutHint('Search', '/')} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Select value={stateFilter} onValueChange={setStateFilter}>
          <SelectTrigger className="w-36" aria-label="State"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All states</SelectItem>
            {Object.entries(STATE_BADGE).map(([k, { label }]) => <SelectItem key={k} value={k}>{label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Title</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Priority</TableHead>
              <TableHead>State</TableHead>
              <TableHead>BoM</TableHead>
              <TableHead>Created</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {ecos.rows.map((eco) => (
              <TableRow key={eco.id} className="erp-table-row cursor-pointer" tabIndex={0}
                onClick={() => setDetailId(eco.id)}
                onKeyDown={(e) => e.key === 'Enter' && setDetailId(eco.id)}>
                <TableCell className="font-mono text-xs">{eco.name}</TableCell>
                <TableCell className="font-medium">{eco.title}</TableCell>
                <TableCell>{TYPE_LABELS[eco.eco_type]}</TableCell>
                <TableCell><Badge variant={PRIORITY_BADGE[eco.priority].variant}>{PRIORITY_BADGE[eco.priority].label}</Badge></TableCell>
                <TableCell><Badge variant={STATE_BADGE[eco.state].variant}>{STATE_BADGE[eco.state].label}</Badge></TableCell>
                <TableCell className="text-xs text-muted-foreground">{eco.bom_id?.slice(0, 8) ?? '—'}</TableCell>
                <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{eco.created_at.slice(0, 10)}</TableCell>
              </TableRow>
            ))}
            {!ecos.rows.length && (
              <TableRow>
                <TableCell colSpan={7} className="py-12 text-center text-sm text-muted-foreground">
                  {ecos.isLoading ? 'Loading...' : (
                    <div className="flex flex-col items-center gap-2">
                      <FileText className="h-8 w-8 opacity-40" />
                      No engineering change orders found.
                    </div>
                  )}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <LoadMore hasNextPage={ecos.hasNextPage} isFetchingNextPage={ecos.isFetchingNextPage}
        fetchNextPage={ecos.fetchNextPage} loaded={ecos.rows.length} total={ecos.total} noun="ECOs" />

      {/* Create Dialog */}
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New Engineering Change Order</DialogTitle>
            <DialogDescription>Propose a change to a BoM, routing or product.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="eco-title">Title</Label>
              <Input id="eco-title" required value={form.title ?? ''} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} placeholder="Change description" />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="eco-type">Type</Label>
                <Select value={form.eco_type ?? 'bom_change'} onValueChange={(v) => setForm((f) => ({ ...f, eco_type: v as Eco['eco_type'] }))}>
                  <SelectTrigger id="eco-type"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(TYPE_LABELS).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="eco-prio">Priority</Label>
                <Select value={form.priority ?? 'normal'} onValueChange={(v) => setForm((f) => ({ ...f, priority: v as Eco['priority'] }))}>
                  <SelectTrigger id="eco-prio"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(PRIORITY_BADGE).map(([k, { label }]) => <SelectItem key={k} value={k}>{label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label htmlFor="eco-bom">BoM ID (optional)</Label>
              <Input id="eco-bom" value={form.bom_id ?? ''} onChange={(e) => setForm((f) => ({ ...f, bom_id: e.target.value || undefined }))} placeholder="BoM UUID" />
            </div>
            <div>
              <Label htmlFor="eco-date">Effective Date</Label>
              <DateInput id="eco-date" value={form.effective_date ?? ''} onChange={(e) => setForm((f) => ({ ...f, effective_date: e.target.value || undefined }))} />
            </div>
            <div>
              <Label htmlFor="eco-desc">Description</Label>
              <Textarea id="eco-desc" value={form.description ?? ''} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value || undefined }))} />
            </div>
            <div>
              <Label htmlFor="eco-reason">Reason</Label>
              <Textarea id="eco-reason" value={form.reason ?? ''} onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value || undefined }))} placeholder="Why is this change needed?" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreating(false)}>Cancel</Button>
            <Button onClick={handleCreate} disabled={createMut.isPending || !form.title}>
              {createMut.isPending ? 'Creating...' : 'Create'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Detail Dialog */}
      {detailId && (
        <EcoDetailDialog id={detailId} onClose={() => setDetailId(null)} />
      )}
    </div>
  );
}

function EcoDetailDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const { hasPermission } = useAuth();
  const { data: eco } = useEco(id);
  const updateMut = useUpdateEco();
  const addLineMut = useAddEcoLine();
  const [addingLine, setAddingLine] = useState(false);
  const [lineForm, setLineForm] = useState({
    change_type: 'modify_line' as EcoLine['change_type'],
    description: '',
    old_value: '',
    new_value: '',
  });

  if (!eco) return null;

  const handleStateChange = async (state: Eco['state']) => {
    try {
      await updateMut.mutateAsync({ id, state });
      toast.success(`ECO ${state === 'done' ? 'completed' : state.replace('_', ' ')}`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const handleAddLine = async () => {
    if (!lineForm.description) return;
    try {
      await addLineMut.mutateAsync({
        eco_id: id,
        change_type: lineForm.change_type,
        description: lineForm.description,
        old_value: lineForm.old_value || undefined,
        new_value: lineForm.new_value || undefined,
      });
      toast.success('Change line added');
      setAddingLine(false);
      setLineForm({ change_type: 'modify_line', description: '', old_value: '', new_value: '' });
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const stateBadge = STATE_BADGE[eco.state];
  const prioBadge = PRIORITY_BADGE[eco.priority];

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5" />
            {eco.name}: {eco.title}
          </DialogTitle>
        </DialogHeader>

        <div className="grid gap-3 text-sm sm:grid-cols-2">
          <div><span className="text-muted-foreground">Type:</span> {TYPE_LABELS[eco.eco_type]}</div>
          <div><span className="text-muted-foreground">Priority:</span> <Badge variant={prioBadge.variant}>{prioBadge.label}</Badge></div>
          <div><span className="text-muted-foreground">State:</span> <Badge variant={stateBadge.variant}>{stateBadge.label}</Badge></div>
          <div><span className="text-muted-foreground">Effective Date:</span> {eco.effective_date?.slice(0, 10) ?? '—'}</div>
          {eco.description && <div className="sm:col-span-2"><span className="text-muted-foreground">Description:</span> {eco.description}</div>}
          {eco.reason && <div className="sm:col-span-2"><span className="text-muted-foreground">Reason:</span> {eco.reason}</div>}
          {eco.impact_analysis && <div className="sm:col-span-2"><span className="text-muted-foreground">Impact:</span> {eco.impact_analysis}</div>}
        </div>

        {/* State transition buttons */}
        <div className="mt-2 flex flex-wrap gap-2">
          {eco.state === 'draft' && hasPermission('edit_ecos') && (
            <Button size="sm" onClick={() => handleStateChange('in_review')}>Submit for Review</Button>
          )}
          {eco.state === 'in_review' && hasPermission('approve_ecos') && (
            <>
              <Button size="sm" onClick={() => handleStateChange('approved')}>Approve</Button>
              <Button size="sm" variant="outline" onClick={() => handleStateChange('cancelled')}>Reject</Button>
            </>
          )}
          {eco.state === 'approved' && hasPermission('apply_ecos') && (
            <Button size="sm" onClick={() => handleStateChange('in_progress')}>Start Implementation</Button>
          )}
          {eco.state === 'in_progress' && hasPermission('apply_ecos') && (
            <Button size="sm" onClick={() => handleStateChange('done')}>Mark Done</Button>
          )}
        </div>

        {/* Change Lines */}
        <div className="mt-4">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-medium">Change Lines</h4>
            {hasPermission('edit_ecos') && eco.state === 'draft' && (
              <Button size="sm" variant="outline" onClick={() => setAddingLine(true)} aria-label="Add change line">
                <Plus className="mr-1 h-3 w-3" /> Add Line
              </Button>
            )}
          </div>
          {eco.lines && eco.lines.length > 0 ? (
            <Table className="mt-2">
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Type</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead>Old Value</TableHead>
                  <TableHead>New Value</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {eco.lines.map((line) => (
                  <TableRow key={line.id} className="erp-table-row">
                    <TableCell><Badge variant="secondary">{CHANGE_TYPE_LABELS[line.change_type]}</Badge></TableCell>
                    <TableCell>{line.description ?? '—'}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{line.old_value ?? '—'}</TableCell>
                    <TableCell className="text-xs">{line.new_value ?? '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">No change lines yet.</p>
          )}
        </div>

        {addingLine && (
          <div className="mt-2 space-y-3 rounded border p-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="cl-type">Change Type</Label>
                <Select value={lineForm.change_type} onValueChange={(v) => setLineForm((f) => ({ ...f, change_type: v as EcoLine['change_type'] }))}>
                  <SelectTrigger id="cl-type"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(CHANGE_TYPE_LABELS).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="cl-desc">Description</Label>
                <Input id="cl-desc" value={lineForm.description} onChange={(e) => setLineForm((f) => ({ ...f, description: e.target.value }))} />
              </div>
              <div>
                <Label htmlFor="cl-old">Old Value</Label>
                <Input id="cl-old" value={lineForm.old_value} onChange={(e) => setLineForm((f) => ({ ...f, old_value: e.target.value }))} />
              </div>
              <div>
                <Label htmlFor="cl-new">New Value</Label>
                <Input id="cl-new" value={lineForm.new_value} onChange={(e) => setLineForm((f) => ({ ...f, new_value: e.target.value }))} />
              </div>
            </div>
            <div className="flex gap-2">
              <Button size="sm" onClick={handleAddLine} disabled={addLineMut.isPending}>Add</Button>
              <Button size="sm" variant="outline" onClick={() => setAddingLine(false)}>Cancel</Button>
            </div>
          </div>
        )}

        <DialogFooter className="mt-4">
          <Button variant="outline" onClick={onClose}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
