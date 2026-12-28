import { useState } from 'react';
import { ClipboardCheck, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EntityPicker } from '@/components/platform/EntityPicker';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import { LoadMore } from '@/components/platform/InfiniteList';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import {
  QC_CHECK_TYPE_LABELS,
  QC_RESULT_LABELS,
  useInfiniteQualityChecks,
  useQualityControlPoints,
  useCreateQualityControlPoint,
  useRecordQualityCheck,
  useUpdateQualityControlPoint,
  type QualityCheck,
  type QualityCheckResult,
  type QualityCheckType,
  type QualityControlPoint,
  type QualityControlPointInput,
} from '@/hooks/useManufacturing';

const ALL = '__all__';

const RESULT_BADGE: Record<QualityCheckResult, 'secondary' | 'success-surface' | 'destructive-surface' | 'warning-surface'> = {
  pending: 'secondary',
  pass: 'success-surface',
  fail: 'destructive-surface',
  warning: 'warning-surface',
};

type CheckRow = QualityCheck & { check_type?: QualityCheckType; mo_name?: string | null; product_name?: string | null };

/** Quality checks recorded on production, and the control points that say what to check. */
export default function QualityControlPage() {
  const { hasPermission } = useAuth();
  const [tab, setTab] = useState('checks');
  const [resultFilter, setResultFilter] = useState<string>(ALL);
  const checks = useInfiniteQualityChecks({ result: resultFilter !== ALL ? (resultFilter as QualityCheckResult) : undefined });
  const controlPoints = useQualityControlPoints();
  const points = controlPoints.data?.data ?? [];
  const [editing, setEditing] = useState<QualityControlPoint | 'new' | null>(null);
  const [recording, setRecording] = useState(false);

  useShortcuts([
    ...(hasPermission('create_quality_checks')
      ? [{ keys: 'r', description: 'Record a quality check', group: 'Quality', run: () => setRecording(true) }]
      : []),
    ...(hasPermission('create_quality_control_points')
      ? [{ keys: 'n', description: 'New control point', group: 'Quality', run: () => { setTab('control-points'); setEditing('new'); } }]
      : []),
  ]);

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Quality Control"
        description="Checks recorded on production, and the control points that define them."
        breadcrumbs={[{ label: 'Manufacturing', href: '/manufacturing' }, { label: 'Quality Control' }]}
      />
      <ActiveScopeBanner />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="checks">Quality Checks</TabsTrigger>
          <TabsTrigger value="control-points">Control Points</TabsTrigger>
        </TabsList>

        <TabsContent value="checks" className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Select value={resultFilter} onValueChange={setResultFilter}>
              <SelectTrigger className="w-40" aria-label="Result filter"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All results</SelectItem>
                {(['pass', 'fail', 'warning'] as const).map((r) => <SelectItem key={r} value={r}>{QC_RESULT_LABELS[r]}</SelectItem>)}
              </SelectContent>
            </Select>
            {hasPermission('create_quality_checks') && (
              <Button onClick={() => setRecording(true)} disabled={!points.length} title={points.length ? shortcutHint('Record a quality check', 'r') : 'Add a control point first'}>
                <ClipboardCheck className="mr-2 h-4 w-4" /> Record a check
              </Button>
            )}
          </div>

          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Control point</TableHead>
                  <TableHead>Product</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Order</TableHead>
                  <TableHead className="text-right">Measured</TableHead>
                  <TableHead>Result</TableHead>
                  <TableHead>Checked by</TableHead>
                  <TableHead>Date</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(checks.rows as CheckRow[]).map((qc) => (
                  <TableRow key={qc.id} className="erp-table-row">
                    <TableCell className="font-medium">{qc.control_point_name ?? '—'}</TableCell>
                    <TableCell>{qc.product_name ?? '—'}</TableCell>
                    <TableCell>{qc.check_type ? QC_CHECK_TYPE_LABELS[qc.check_type] : '—'}</TableCell>
                    <TableCell>{qc.mo_name ?? '—'}</TableCell>
                    <TableCell className="text-right tabular-nums">{qc.measure_value != null ? Number(qc.measure_value).toLocaleString() : ''}</TableCell>
                    <TableCell><Badge variant={RESULT_BADGE[qc.result]}>{QC_RESULT_LABELS[qc.result]}</Badge></TableCell>
                    <TableCell>{qc.checked_by_name ?? '—'}</TableCell>
                    <TableCell className="whitespace-nowrap text-xs">{(qc.checked_at ?? qc.created_at).slice(0, 10)}</TableCell>
                  </TableRow>
                ))}
                {!checks.rows.length && (
                  <TableRow>
                    <TableCell colSpan={8} className="py-12 text-center text-sm text-muted-foreground">
                      {checks.isLoading ? 'Loading...' : 'No quality checks recorded yet.'}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          <LoadMore hasNextPage={!!checks.hasNextPage} isFetchingNextPage={checks.isFetchingNextPage}
            fetchNextPage={checks.fetchNextPage} loaded={checks.rows.length} total={checks.total} noun="checks" />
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
                  <TableHead>Work center</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Blocking</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {points.map((cp) => (
                  <TableRow key={cp.id} className="erp-table-row cursor-pointer" tabIndex={0}
                    onClick={() => hasPermission('edit_quality_control_points') && setEditing(cp)}
                    onKeyDown={(e) => e.key === 'Enter' && hasPermission('edit_quality_control_points') && setEditing(cp)}>
                    <TableCell className="font-medium">{cp.name}</TableCell>
                    <TableCell>{cp.product_name ?? 'All products'}</TableCell>
                    <TableCell>{cp.work_center_name ?? 'Any'}</TableCell>
                    <TableCell>{QC_CHECK_TYPE_LABELS[cp.check_type] ?? cp.check_type}</TableCell>
                    <TableCell>{cp.is_blocking ? 'Yes' : 'No'}</TableCell>
                    <TableCell><Badge variant={cp.active ? 'success-surface' : 'secondary'}>{cp.active ? 'Active' : 'Archived'}</Badge></TableCell>
                  </TableRow>
                ))}
                {!points.length && (
                  <TableRow>
                    <TableCell colSpan={6} className="py-12 text-center text-sm text-muted-foreground">
                      {controlPoints.isLoading ? 'Loading...' : 'No control points yet.'}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
      </Tabs>

      {editing && <ControlPointDialog point={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {recording && <RecordCheckDialog points={points.filter((p) => p.active)} onClose={() => setRecording(false)} />}
    </div>
  );
}

function ControlPointDialog({ point, onClose }: { point: QualityControlPoint | null; onClose: () => void }) {
  const isNew = !point;
  const [form, setForm] = useState({
    name: point?.name ?? '',
    product_id: point?.product_id ?? null as string | null,
    work_center_id: point?.work_center_id ?? null as string | null,
    check_type: (point?.check_type ?? 'pass_fail') as QualityCheckType,
    measure_min: point?.measure_min ?? '',
    measure_max: point?.measure_max ?? '',
    measure_unit: point?.measure_unit ?? '',
    is_blocking: point?.is_blocking ?? false,
    instructions: point?.instructions ?? '',
    active: point?.active ?? true,
  });
  const create = useCreateQualityControlPoint();
  const update = useUpdateQualityControlPoint();
  const saving = create.isPending || update.isPending;

  const handleSave = async () => {
    if (!form.name.trim()) { toast.error('Give the control point a name'); return; }
    const measure = form.check_type === 'measure';
    const input: QualityControlPointInput = {
      name: form.name.trim(),
      check_type: form.check_type,
      is_blocking: form.is_blocking,
      ...(form.product_id ? { product_id: form.product_id } : {}),
      ...(form.work_center_id ? { work_center_id: form.work_center_id } : {}),
      ...(measure && form.measure_min !== '' ? { measure_min: Number(form.measure_min) } : {}),
      ...(measure && form.measure_max !== '' ? { measure_max: Number(form.measure_max) } : {}),
      ...(measure && form.measure_unit.trim() ? { measure_unit: form.measure_unit.trim() } : {}),
      ...(form.instructions.trim() ? { instructions: form.instructions.trim() } : {}),
    };
    try {
      if (isNew) await create.mutateAsync(input);
      else await update.mutateAsync({ id: point.id, input: { ...input, active: form.active } });
      toast.success(isNew ? 'Control point created' : 'Control point saved');
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isNew ? 'New control point' : 'Edit control point'}</DialogTitle>
          <DialogDescription>What to check, for which product or work center.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="cp-name">Name</Label>
            <Input id="cp-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Leg length" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="cp-product">Product</Label>
              <EntityPicker id="cp-product" type="product" value={form.product_id} placeholder="All products" allowClear
                onChange={(id) => setForm({ ...form, product_id: id })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cp-wc">Work center</Label>
              <EntityPicker id="cp-wc" type="work_center" value={form.work_center_id} placeholder="Any" allowClear
                onChange={(id) => setForm({ ...form, work_center_id: id })} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cp-type">Type</Label>
            <Select value={form.check_type} onValueChange={(v) => setForm({ ...form, check_type: v as QualityCheckType })}>
              <SelectTrigger id="cp-type"><SelectValue /></SelectTrigger>
              <SelectContent>
                {(Object.keys(QC_CHECK_TYPE_LABELS) as QualityCheckType[]).map((t) => <SelectItem key={t} value={t}>{QC_CHECK_TYPE_LABELS[t]}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {form.check_type === 'measure' && (
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="cp-min">Minimum</Label>
                <Input id="cp-min" type="number" step="any" value={form.measure_min} onChange={(e) => setForm({ ...form, measure_min: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cp-max">Maximum</Label>
                <Input id="cp-max" type="number" step="any" value={form.measure_max} onChange={(e) => setForm({ ...form, measure_max: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cp-unit">Unit</Label>
                <Input id="cp-unit" value={form.measure_unit} onChange={(e) => setForm({ ...form, measure_unit: e.target.value })} placeholder="mm" />
              </div>
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="cp-instructions">Instructions</Label>
            <Textarea id="cp-instructions" rows={3} value={form.instructions} onChange={(e) => setForm({ ...form, instructions: e.target.value })} />
          </div>
          <div className="flex items-center gap-2">
            <Switch id="cp-blocking" checked={form.is_blocking} onCheckedChange={(v: boolean) => setForm({ ...form, is_blocking: v })} />
            <Label htmlFor="cp-blocking" className="font-normal">Blocking (a failed check stops the order)</Label>
          </div>
          {!isNew && (
            <div className="flex items-center gap-2">
              <Switch id="cp-active" checked={form.active} onCheckedChange={(v: boolean) => setForm({ ...form, active: v })} />
              <Label htmlFor="cp-active" className="font-normal">Active</Label>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => { void handleSave(); }} disabled={saving}>{saving ? 'Saving...' : isNew ? 'Create' : 'Save'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RecordCheckDialog({ points, onClose }: { points: QualityControlPoint[]; onClose: () => void }) {
  const record = useRecordQualityCheck();
  const [pointId, setPointId] = useState(points[0]?.id ?? '');
  const [moId, setMoId] = useState<string | null>(null);
  const [result, setResult] = useState<'pass' | 'fail' | 'warning'>('pass');
  const [measure, setMeasure] = useState('');
  const [notes, setNotes] = useState('');
  const point = points.find((p) => p.id === pointId);

  const save = async () => {
    if (!pointId) { toast.error('Choose the control point'); return; }
    try {
      await record.mutateAsync({
        control_point_id: pointId,
        result,
        ...(moId ? { mo_id: moId } : {}),
        ...(point?.check_type === 'measure' && measure !== '' ? { measure_value: Number(measure) } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      });
      toast.success('Quality check recorded');
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Record a quality check</DialogTitle>
          <DialogDescription>{point?.instructions || 'The result of checking a control point.'}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="qc-point">Control point</Label>
            <Select value={pointId} onValueChange={setPointId}>
              <SelectTrigger id="qc-point"><SelectValue placeholder="Choose…" /></SelectTrigger>
              <SelectContent>
                {points.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}{p.product_name ? ` · ${p.product_name}` : ''}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="qc-mo">Manufacturing order</Label>
            <EntityPicker id="qc-mo" type="manufacturing_order" value={moId} placeholder="None" allowClear onChange={setMoId} />
          </div>
          {point?.check_type === 'measure' && (
            <div className="space-y-1.5">
              <Label htmlFor="qc-measure">
                Measured{point.measure_unit ? ` (${point.measure_unit})` : ''}
                {point.measure_min != null || point.measure_max != null ? ` · expected ${point.measure_min ?? '…'} to ${point.measure_max ?? '…'}` : ''}
              </Label>
              <Input id="qc-measure" type="number" step="any" value={measure} onChange={(e) => setMeasure(e.target.value)} />
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="qc-result">Result</Label>
            <Select value={result} onValueChange={(v) => setResult(v as 'pass' | 'fail' | 'warning')}>
              <SelectTrigger id="qc-result"><SelectValue /></SelectTrigger>
              <SelectContent>
                {(['pass', 'fail', 'warning'] as const).map((r) => <SelectItem key={r} value={r}>{QC_RESULT_LABELS[r]}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="qc-notes">Notes</Label>
            <Textarea id="qc-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => { void save(); }} disabled={record.isPending}>{record.isPending ? 'Saving...' : 'Record'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
