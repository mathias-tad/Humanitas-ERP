import { useEffect, useRef, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import { LoadMore } from '@/components/platform/InfiniteList';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import {
  useInfiniteQualityChecks,
  useQualityControlPoints,
  useCreateQualityControlPoint,
  useUpdateQualityControlPoint,
  type QualityCheckState,
  type QualityControlPoint,
  type QualityControlPointInput,
} from '@/hooks/useManufacturing';

const ALL = '__all__';

const QC_STATE_LABELS: Record<QualityCheckState, string> = { todo: 'To Do', pass: 'Pass', fail: 'Fail' };
const QC_BADGE_VARIANT: Record<QualityCheckState, 'secondary' | 'success-surface' | 'destructive-surface'> = {
  todo: 'secondary',
  pass: 'success-surface',
  fail: 'destructive-surface',
};

export default function QualityControlPage() {
  const { hasPermission } = useAuth();
  const [tab, setTab] = useState('checks');
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [stateFilter, setStateFilter] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const checks = useInfiniteQualityChecks({
    search: term || undefined,
    state: (stateFilter || undefined) as QualityCheckState | undefined,
  });

  const controlPoints = useQualityControlPoints();
  const [editing, setEditing] = useState<QualityControlPoint | 'new' | null>(null);

  useShortcuts([
    { keys: '/', description: 'Search quality checks', group: 'Quality', run: () => searchRef.current?.focus() },
    ...(hasPermission('create_quality_control_points')
      ? [{ keys: 'n', description: 'New control point', group: 'Quality', run: () => setEditing('new') }]
      : []),
  ]);

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Quality Control"
        description="Quality checks on production and control point configuration."
        breadcrumbs={[
          { label: 'Manufacturing', href: '/manufacturing' },
          { label: 'Quality Control' },
        ]}
      />
      <ActiveScopeBanner />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="checks">Quality Checks</TabsTrigger>
          <TabsTrigger value="control-points">Control Points</TabsTrigger>
        </TabsList>

        <TabsContent value="checks" className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-full max-w-sm">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                ref={searchRef}
                className="pl-8"
                placeholder="Search checks..."
                aria-label="Search quality checks"
                title={shortcutHint('Search quality checks', '/')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <Select value={stateFilter || ALL} onValueChange={(v) => setStateFilter(v === ALL ? '' : v)}>
              <SelectTrigger className="w-36" aria-label="State filter">
                <SelectValue placeholder="All states" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All states</SelectItem>
                <SelectItem value="todo">To Do</SelectItem>
                <SelectItem value="pass">Pass</SelectItem>
                <SelectItem value="fail">Fail</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Product</TableHead>
                  <TableHead>Check Type</TableHead>
                  <TableHead>MO</TableHead>
                  <TableHead>State</TableHead>
                  <TableHead>Checked By</TableHead>
                  <TableHead>Date</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {checks.rows.map((qc) => (
                  <TableRow key={qc.id} className="erp-table-row">
                    <TableCell className="font-medium">{qc.name}</TableCell>
                    <TableCell>{qc.product_name}</TableCell>
                    <TableCell className="capitalize">{qc.check_type.replace('_', ' ')}</TableCell>
                    <TableCell>{qc.mo_name ?? '—'}</TableCell>
                    <TableCell><Badge variant={QC_BADGE_VARIANT[qc.state]}>{QC_STATE_LABELS[qc.state]}</Badge></TableCell>
                    <TableCell>{qc.checked_by_name ?? '—'}</TableCell>
                    <TableCell className="text-xs">{qc.checked_at?.slice(0, 10) ?? '—'}</TableCell>
                  </TableRow>
                ))}
                {!checks.rows.length && (
                  <TableRow>
                    <TableCell colSpan={7} className="py-12 text-center text-sm text-muted-foreground">
                      {checks.isLoading ? 'Loading...' : 'No quality checks found.'}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          <LoadMore
            hasNextPage={!!checks.hasNextPage}
            isFetchingNextPage={checks.isFetchingNextPage}
            fetchNextPage={checks.fetchNextPage}
            loaded={checks.rows.length}
            total={checks.total}
            noun="checks"
          />
        </TabsContent>

        <TabsContent value="control-points" className="mt-4 space-y-4">
          {hasPermission('create_quality_control_points') && (
            <div className="flex justify-end">
              <Button onClick={() => setEditing('new')} title={shortcutHint('New control point', 'n')}>
                <Plus className="mr-2 h-4 w-4" /> New control point
              </Button>
            </div>
          )}

          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Product</TableHead>
                  <TableHead>Work Center</TableHead>
                  <TableHead>Check Type</TableHead>
                  <TableHead>Active</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(controlPoints.data ?? []).map((cp) => (
                  <TableRow
                    key={cp.id}
                    className="erp-table-row cursor-pointer"
                    onClick={() => hasPermission('edit_quality_control_points') && setEditing(cp)}
                    tabIndex={0}
                    onKeyDown={(e) => e.key === 'Enter' && hasPermission('edit_quality_control_points') && setEditing(cp)}
                  >
                    <TableCell className="font-medium">{cp.name}</TableCell>
                    <TableCell>{cp.product_name ?? 'All products'}</TableCell>
                    <TableCell>{cp.work_center_name ?? 'Any'}</TableCell>
                    <TableCell className="capitalize">{cp.check_type.replace('_', ' ')}</TableCell>
                    <TableCell>
                      <Badge variant={cp.is_active ? 'success-surface' : 'secondary'}>
                        {cp.is_active ? 'Active' : 'Inactive'}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
                {!(controlPoints.data ?? []).length && (
                  <TableRow>
                    <TableCell colSpan={5} className="py-12 text-center text-sm text-muted-foreground">
                      {controlPoints.isLoading ? 'Loading...' : 'No control points configured.'}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
      </Tabs>

      {editing && (
        <ControlPointDialog
          point={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function ControlPointDialog({ point, onClose }: { point: QualityControlPoint | null; onClose: () => void }) {
  const isNew = !point;
  const [form, setForm] = useState<QualityControlPointInput>({
    name: point?.name ?? '',
    check_type: point?.check_type ?? 'pass_fail',
    measure_min: point?.measure_min != null ? Number(point.measure_min) : null,
    measure_max: point?.measure_max != null ? Number(point.measure_max) : null,
    measure_uom: point?.measure_uom ?? null,
    instructions: point?.instructions ?? null,
    is_active: point?.is_active ?? true,
  });

  const create = useCreateQualityControlPoint();
  const update = useUpdateQualityControlPoint();
  const saving = create.isPending || update.isPending;

  const handleSave = () => {
    if (!form.name) return toast.error('Name is required');
    if (isNew) {
      create.mutate(form, {
        onSuccess: () => { toast.success('Control point created'); onClose(); },
        onError: (e) => toast.error(errorMessage(e)),
      });
    } else {
      update.mutate(
        { id: point.id, input: form },
        {
          onSuccess: () => { toast.success('Control point updated'); onClose(); },
          onError: (e) => toast.error(errorMessage(e)),
        },
      );
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{isNew ? 'New Control Point' : 'Edit Control Point'}</DialogTitle>
          <DialogDescription>Define what to check during production.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="cp-name">Name</Label>
            <Input id="cp-name" value={form.name ?? ''} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="cp-type">Check Type</Label>
            <Select value={form.check_type ?? 'pass_fail'} onValueChange={(v) => setForm((f) => ({ ...f, check_type: v as QualityControlPointInput['check_type'] }))}>
              <SelectTrigger id="cp-type" aria-label="Check type"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="pass_fail">Pass / Fail</SelectItem>
                <SelectItem value="measure">Measurement</SelectItem>
                <SelectItem value="text">Text</SelectItem>
                <SelectItem value="picture">Picture</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {form.check_type === 'measure' && (
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-2">
                <Label htmlFor="cp-min">Min</Label>
                <Input id="cp-min" type="number" value={form.measure_min ?? ''} onChange={(e) => setForm((f) => ({ ...f, measure_min: e.target.value ? Number(e.target.value) : null }))} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="cp-max">Max</Label>
                <Input id="cp-max" type="number" value={form.measure_max ?? ''} onChange={(e) => setForm((f) => ({ ...f, measure_max: e.target.value ? Number(e.target.value) : null }))} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="cp-uom">Unit</Label>
                <Input id="cp-uom" value={form.measure_uom ?? ''} onChange={(e) => setForm((f) => ({ ...f, measure_uom: e.target.value || null }))} />
              </div>
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="cp-instructions">Instructions</Label>
            <Input id="cp-instructions" value={form.instructions ?? ''} onChange={(e) => setForm((f) => ({ ...f, instructions: e.target.value || null }))} />
          </div>
          <div className="flex items-center gap-2">
            <Switch checked={form.is_active ?? true} onCheckedChange={(v) => setForm((f) => ({ ...f, is_active: v }))} />
            <Label>Active</Label>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? 'Saving...' : isNew ? 'Create' : 'Save'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
