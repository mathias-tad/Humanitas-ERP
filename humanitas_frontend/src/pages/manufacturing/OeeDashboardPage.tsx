import { useEffect, useRef, useState } from 'react';
import { Activity, Search } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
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
  useOeeSnapshots,
  useRecordOeeSnapshot,
  type OeeSnapshotInput,
} from '@/hooks/useManufacturing';

const pct = (v: string | number | undefined) => `${Number(v ?? 0).toFixed(1)}%`;

function oeeVariant(oee: number): 'success-surface' | 'warning-surface' | 'destructive-surface' {
  if (oee >= 85) return 'success-surface';
  if (oee >= 60) return 'warning-surface';
  return 'destructive-surface';
}

export default function OeeDashboardPage() {
  const { hasPermission } = useAuth();
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [recording, setRecording] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters: Record<string, string | number | boolean | null | undefined> = { search: term || undefined };
  const snapshots = useOeeSnapshots(filters);
  const recordMut = useRecordOeeSnapshot();

  const [form, setForm] = useState<Partial<OeeSnapshotInput>>({
    availability: 100,
    performance: 100,
    quality_rate: 100,
  });

  useShortcuts([
    { keys: '/', description: 'Search OEE snapshots', group: 'Manufacturing', run: () => searchRef.current?.focus() },
    ...(hasPermission('create_oee_snapshots')
      ? [{ keys: 'n', description: 'Record OEE', group: 'Manufacturing', run: () => setRecording(true) }]
      : []),
  ]);

  const computedOee = ((form.availability ?? 100) * (form.performance ?? 100) * (form.quality_rate ?? 100)) / 10000;

  const handleRecord = async () => {
    if (!form.equipment_id || !form.snapshot_date) return;
    try {
      await recordMut.mutateAsync(form as OeeSnapshotInput);
      toast.success('OEE recorded');
      setRecording(false);
      setForm({ availability: 100, performance: 100, quality_rate: 100 });
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="OEE Dashboard"
        description="Overall Equipment Effectiveness — availability × performance × quality."
        breadcrumbs={[{ label: 'Manufacturing', href: '/manufacturing' }, { label: 'OEE' }]}
        actions={
          hasPermission('create_oee_snapshots') ? (
            <Button onClick={() => setRecording(true)} title={shortcutHint('Record OEE', 'n')}>
              <Activity className="mr-2 h-4 w-4" /> Record OEE
            </Button>
          ) : undefined
        }
      />
      <ActiveScopeBanner />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input ref={searchRef} className="pl-8" placeholder="Search snapshots" aria-label="Search OEE snapshots"
            title={shortcutHint('Search', '/')} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Equipment</TableHead>
              <TableHead>Shift Date</TableHead>
              <TableHead className="text-right">Availability</TableHead>
              <TableHead className="text-right">Performance</TableHead>
              <TableHead className="text-right">Quality</TableHead>
              <TableHead className="text-right">OEE</TableHead>
              <TableHead>Notes</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {snapshots.rows.map((s) => {
              const oeeVal = Number(s.oee);
              return (
                <TableRow key={s.id} className="erp-table-row">
                  <TableCell className="font-medium">{s.equipment_name ?? s.equipment_id}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs">{s.snapshot_date.slice(0, 10)}</TableCell>
                  <TableCell className="text-right tabular-nums">{pct(s.availability)}</TableCell>
                  <TableCell className="text-right tabular-nums">{pct(s.performance)}</TableCell>
                  <TableCell className="text-right tabular-nums">{pct(s.quality_rate)}</TableCell>
                  <TableCell className="text-right">
                    <Badge variant={oeeVariant(oeeVal)}>{pct(oeeVal)}</Badge>
                  </TableCell>
                  <TableCell className="max-w-[200px] truncate text-xs text-muted-foreground">{s.notes ?? '—'}</TableCell>
                </TableRow>
              );
            })}
            {!snapshots.rows.length && (
              <TableRow>
                <TableCell colSpan={7} className="py-12 text-center text-sm text-muted-foreground">
                  {snapshots.isLoading ? 'Loading...' : (
                    <div className="flex flex-col items-center gap-2">
                      <Activity className="h-8 w-8 opacity-40" />
                      No OEE snapshots yet.
                    </div>
                  )}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <LoadMore hasNextPage={snapshots.hasNextPage} isFetchingNextPage={snapshots.isFetchingNextPage}
        fetchNextPage={snapshots.fetchNextPage} loaded={snapshots.rows.length} total={snapshots.total} noun="snapshots" />

      {/* Record OEE Dialog */}
      <Dialog open={recording} onOpenChange={setRecording}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Record OEE Snapshot</DialogTitle>
            <DialogDescription>Log availability, performance and quality for a shift.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="oee-equip">Equipment ID</Label>
                <Input id="oee-equip" required value={form.equipment_id ?? ''} onChange={(e) => setForm((f) => ({ ...f, equipment_id: e.target.value }))} placeholder="Equipment UUID" />
              </div>
              <div>
                <Label htmlFor="oee-date">Shift Date</Label>
                <DateInput id="oee-date" required value={form.snapshot_date ?? ''} onChange={(e) => setForm((f) => ({ ...f, snapshot_date: e.target.value }))} />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <Label htmlFor="oee-avail">Availability %</Label>
                <Input id="oee-avail" type="number" min={0} max={100} step="0.1" value={form.availability ?? 100}
                  onChange={(e) => setForm((f) => ({ ...f, availability: Number(e.target.value) }))} />
              </div>
              <div>
                <Label htmlFor="oee-perf">Performance %</Label>
                <Input id="oee-perf" type="number" min={0} max={100} step="0.1" value={form.performance ?? 100}
                  onChange={(e) => setForm((f) => ({ ...f, performance: Number(e.target.value) }))} />
              </div>
              <div>
                <Label htmlFor="oee-qual">Quality %</Label>
                <Input id="oee-qual" type="number" min={0} max={100} step="0.1" value={form.quality_rate ?? 100}
                  onChange={(e) => setForm((f) => ({ ...f, quality_rate: Number(e.target.value) }))} />
              </div>
            </div>
            <div className="rounded-lg bg-muted px-4 py-3 text-center">
              <span className="text-sm text-muted-foreground">Computed OEE:</span>
              <span className="ml-2 text-lg font-semibold">
                <Badge variant={oeeVariant(computedOee)} className="text-base">{computedOee.toFixed(1)}%</Badge>
              </span>
            </div>
            <div>
              <Label htmlFor="oee-notes">Notes</Label>
              <Textarea id="oee-notes" value={form.notes ?? ''} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value || undefined }))} placeholder="Optional shift notes" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRecording(false)}>Cancel</Button>
            <Button onClick={handleRecord} disabled={recordMut.isPending || !form.equipment_id || !form.snapshot_date}>
              {recordMut.isPending ? 'Recording...' : 'Record'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
