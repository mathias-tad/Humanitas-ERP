import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Layers, Plus, Search, Waves } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { LoadMore } from '@/components/platform/InfiniteList';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import { STEP_LABELS, type Step } from '@/hooks/useInventoryRoutes';
import { TRANSFER_TYPE_LABELS, TRANSFER_TYPES, useInfiniteInventoryWarehouses, type TransferType } from '@/hooks/useInventory';
import {
  BATCH_STATE_LABELS, candidatesProblem, progressText, useBatchCandidates, useCreateBatch, useCreateWave, useInfiniteBatches,
  type BatchState,
} from '@/hooks/useInventoryBatches';

const ALL = '__all__';
type Tab = 'open' | 'done' | 'all';
const TONE: Record<BatchState, 'default' | 'secondary' | 'outline' | 'destructive'> = {
  draft: 'outline', in_progress: 'secondary', done: 'default', cancelled: 'destructive',
};

/**
 * Batch and wave transfers (featureslist §2; Odoo Inventory -> Batch Transfers / Wave Transfers):
 * transfers of one warehouse, type and step picked together from one pick list and marked done
 * together. New batch: tick the open transfers. Make a wave: the oldest ready ones of a warehouse.
 */
export default function BatchesPage() {
  const { hasPermission } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>('open');
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [creating, setCreating] = useState(false);
  const [waving, setWaving] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const list = useInfiniteBatches({ state: tab === 'all' ? undefined : tab, search: term || undefined });

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="Batch Transfers"
        description="Pick several transfers in one round: one pick list by location, one Mark done."
        actions={hasPermission('create_batch_transfers') ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setWaving(true)}><Waves className="mr-1 h-4 w-4" /> Make a wave</Button>
            <Button onClick={() => setCreating(true)}><Plus className="mr-1 h-4 w-4" /> New batch</Button>
          </div>
        ) : undefined}
      />
      <ActiveScopeBanner />
      <div className="flex flex-wrap items-center gap-2">
        <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
          <TabsList>
            <TabsTrigger value="open">Open</TabsTrigger>
            <TabsTrigger value="done">Done</TabsTrigger>
            <TabsTrigger value="all">All</TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="relative w-full max-w-xs">
          <Search className="absolute left-2.5 top-2 h-4 w-4 text-muted-foreground" />
          <Input className="pl-8" placeholder="Batch or transfer number" aria-label="Search batches" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>
      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Batch</TableHead>
              <TableHead>Warehouse</TableHead>
              <TableHead>Operation</TableHead>
              <TableHead>Responsible</TableHead>
              <TableHead>Progress</TableHead>
              <TableHead className="text-right">Lines</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.rows.map((b) => (
              <TableRow key={b.id} className="erp-table-row cursor-pointer" onClick={() => navigate(`/inventory/batch-transfers/${b.id}`)}>
                <TableCell className="font-medium">
                  {b.kind === 'wave' ? <Waves className="mr-1 inline h-3.5 w-3.5 text-muted-foreground" /> : <Layers className="mr-1 inline h-3.5 w-3.5 text-muted-foreground" />}
                  {b.name}
                </TableCell>
                <TableCell>{b.warehouse_name ?? '—'}</TableCell>
                <TableCell>
                  {b.transfer_type ? TRANSFER_TYPE_LABELS[b.transfer_type] : '—'}
                  {b.step ? <span className="text-xs text-muted-foreground"> · {STEP_LABELS[b.step as Step] ?? b.step}</span> : null}
                </TableCell>
                <TableCell>{b.responsible_name ?? '—'}</TableCell>
                <TableCell className="text-xs">{progressText(b)}</TableCell>
                <TableCell className="text-right tabular-nums">{b.line_count ?? '—'}</TableCell>
                <TableCell><Badge variant={TONE[b.state]}>{BATCH_STATE_LABELS[b.state]}</Badge></TableCell>
              </TableRow>
            ))}
            {!list.rows.length && (
              <TableRow>
                <TableCell colSpan={7} className="py-12 text-center text-sm text-muted-foreground">
                  {list.isLoading ? 'Loading…' : 'No batches yet. Group open transfers with New batch, or let Make a wave pick the oldest ready ones.'}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <LoadMore hasNextPage={list.hasNextPage} isFetchingNextPage={list.isFetchingNextPage} fetchNextPage={list.fetchNextPage}
        loaded={list.rows.length} total={list.total} noun="batches" />
      <NewBatchDialog open={creating} onClose={() => setCreating(false)} onCreated={(id) => navigate(`/inventory/batch-transfers/${id}`)} />
      <WaveDialog open={waving} onClose={() => setWaving(false)} onCreated={(id) => navigate(`/inventory/batch-transfers/${id}`)} />
    </div>
  );
}

function NewBatchDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const warehouses = useInfiniteInventoryWarehouses({});
  const [warehouseId, setWarehouseId] = useState<string>('');
  const [type, setType] = useState<TransferType | ''>('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const candidates = useBatchCandidates({ warehouse_id: warehouseId || undefined, transfer_type: type || undefined }, open);
  const create = useCreateBatch();
  const rows = useMemo(() => candidates.data?.data ?? [], [candidates.data]);
  const chosen = rows.filter((r) => picked.has(r.id));
  const problem = chosen.length ? candidatesProblem(chosen) : null;

  useEffect(() => { if (open) setPicked(new Set()); }, [open, warehouseId, type]);
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const submit = async () => {
    try {
      const b = await create.mutateAsync({ transfer_ids: [...picked] });
      toast.success(`${b.name} created`);
      onClose();
      onCreated(b.id);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>New batch</DialogTitle>
          <DialogDescription>Tick the open transfers to pick together. They must be of one warehouse, type and step.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-2">
          <Select value={warehouseId || ALL} onValueChange={(v) => setWarehouseId(v === ALL ? '' : v)}>
            <SelectTrigger className="w-48" aria-label="Warehouse"><SelectValue placeholder="Any warehouse" /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Any warehouse</SelectItem>
              {warehouses.rows.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={type || ALL} onValueChange={(v) => setType(v === ALL ? '' : (v as TransferType))}>
            <SelectTrigger className="w-44" aria-label="Type"><SelectValue placeholder="Any type" /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Any type</SelectItem>
              {TRANSFER_TYPES.map((t) => <SelectItem key={t} value={t}>{TRANSFER_TYPE_LABELS[t]}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="max-h-80 overflow-y-auto rounded border">
          <Table>
            <TableHeader className="erp-table-header">
              <TableRow>
                <TableHead className="w-8" />
                <TableHead>Transfer</TableHead>
                <TableHead>Operation</TableHead>
                <TableHead>Partner / source</TableHead>
                <TableHead>Scheduled</TableHead>
                <TableHead className="text-right">Lines</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id} className="erp-table-row cursor-pointer" onClick={() => toggle(r.id)}>
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <Checkbox aria-label={`Select ${r.name}`} checked={picked.has(r.id)} onCheckedChange={() => toggle(r.id)} />
                  </TableCell>
                  <TableCell className="font-medium">{r.name}</TableCell>
                  <TableCell className="text-xs">
                    {TRANSFER_TYPE_LABELS[r.transfer_type]}{r.step ? ` · ${STEP_LABELS[r.step as Step] ?? r.step}` : ''}
                    <div className="text-muted-foreground">{r.from_warehouse_name ?? r.to_warehouse_name ?? ''}</div>
                  </TableCell>
                  <TableCell className="text-xs">{r.partner_name ?? r.origin ?? '—'}</TableCell>
                  <TableCell className="text-xs">{r.scheduled_date ? String(r.scheduled_date).slice(0, 10) : '—'}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.move_count}</TableCell>
                </TableRow>
              ))}
              {!rows.length && (
                <TableRow>
                  <TableCell colSpan={6} className="py-8 text-center text-sm text-muted-foreground">
                    {candidates.isLoading ? 'Loading…' : 'No open transfers outside a batch.'}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
        {problem && <p className="text-sm text-destructive">{problem}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => void submit()} disabled={!chosen.length || !!problem || create.isPending}>
            Create batch{chosen.length ? ` (${chosen.length})` : ''}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function WaveDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const warehouses = useInfiniteInventoryWarehouses({});
  const [warehouseId, setWarehouseId] = useState('');
  const [type, setType] = useState<TransferType | ''>('');
  const [step, setStep] = useState<Step | ''>('');
  const [size, setSize] = useState('10');
  const wave = useCreateWave();

  const submit = async () => {
    try {
      const b = await wave.mutateAsync({
        warehouse_id: warehouseId, ...(type ? { transfer_type: type } : {}), ...(step ? { step } : {}), max_transfers: Number(size) || 10,
      });
      toast.success(`${b.name} created with ${b.transfer_count} transfer${b.transfer_count === 1 ? '' : 's'}`);
      onClose();
      onCreated(b.id);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Make a wave</DialogTitle>
          <DialogDescription>The oldest ready transfers of the warehouse that are in no batch yet, all of one kind.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="wave-wh">Warehouse</Label>
            <Select value={warehouseId} onValueChange={setWarehouseId}>
              <SelectTrigger id="wave-wh"><SelectValue placeholder="Choose a warehouse" /></SelectTrigger>
              <SelectContent>{warehouses.rows.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5">
              <Label htmlFor="wave-type">Type</Label>
              <Select value={type || ALL} onValueChange={(v) => setType(v === ALL ? '' : (v as TransferType))}>
                <SelectTrigger id="wave-type"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Any</SelectItem>
                  {TRANSFER_TYPES.map((t) => <SelectItem key={t} value={t}>{TRANSFER_TYPE_LABELS[t]}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="wave-step">Step</Label>
              <Select value={step || ALL} onValueChange={(v) => setStep(v === ALL ? '' : (v as Step))}>
                <SelectTrigger id="wave-step"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Any</SelectItem>
                  {(['pick', 'pack', 'ship', 'receive', 'store'] as Step[]).map((s) => <SelectItem key={s} value={s}>{STEP_LABELS[s]}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="wave-size">How many transfers (at most)</Label>
            <Input id="wave-size" inputMode="numeric" className="w-28" value={size} onChange={(e) => setSize(e.target.value.replace(/[^0-9]/g, ''))} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => void submit()} disabled={!warehouseId || wave.isPending}>Make the wave</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
