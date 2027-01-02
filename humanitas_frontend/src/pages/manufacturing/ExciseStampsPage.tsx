import { useEffect, useRef, useState } from 'react';
import { Plus, Search, Stamp, Tag } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { LoadMore } from '@/components/platform/InfiniteList';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import { CompanyBranchSelect } from '@/components/platform/CompanyBranchSelect';
import { DateInput } from '@/components/ui/date-input';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import {
  useExciseStamps, useCreateExciseStamp, useApplyExciseStamp,
  useExciseRemovals, useCreateExciseRemoval,
} from '@/hooks/useManufacturing';

const ALL = '__all__';
const STAMP_STATUS: Record<string, { label: string; variant: 'success-surface' | 'warning-surface' | 'secondary' }> = {
  available: { label: 'Available', variant: 'secondary' }, applied: { label: 'Applied', variant: 'success-surface' },
  damaged: { label: 'Damaged', variant: 'warning-surface' },
};

export default function ExciseStampsPage() {
  const { hasPermission } = useAuth();
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [statusF, setStatusF] = useState(ALL);
  const [tab, setTab] = useState('stamps');
  const [dialog, setDialog] = useState<{ type: string; data?: unknown } | null>(null);

  useEffect(() => { const t = setTimeout(() => setTerm(search.trim()), 300); return () => clearTimeout(t); }, [search]);
  const stampFilters = { search: term || undefined, status: statusF !== ALL ? statusF : undefined };
  const stamps = useExciseStamps(stampFilters);
  const removals = useExciseRemovals({ search: term || undefined });

  useShortcuts([
    { keys: '/', description: 'Search excise stamps', group: 'Manufacturing', run: () => searchRef.current?.focus() },
    ...(hasPermission('create_excise_stamps') ? [{ keys: 'n', description: 'New stamp', group: 'Manufacturing', run: () => setDialog({ type: tab }) }] : []),
  ]);

  return (
    <div className="space-y-6 p-6">
      <PageHeader title="Excise Stamps & Marking" description="Manage excise stamps, apply to products, and track factory removals."
        breadcrumbs={[{ label: 'Manufacturing', href: '/manufacturing' }, { label: 'Excise Stamps' }]}
        actions={hasPermission('create_excise_stamps') ? <Button onClick={() => setDialog({ type: tab })} title={shortcutHint('New', 'n')}><Plus className="mr-2 h-4 w-4" /> New</Button> : undefined}
      />
      <ActiveScopeBanner />
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" /><Input ref={searchRef} className="pl-8" placeholder="Search stamps" aria-label="Search stamps" title={shortcutHint('Search', '/')} value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        {tab === 'stamps' && <Select value={statusF} onValueChange={setStatusF}><SelectTrigger className="w-36"><SelectValue placeholder="Status" /></SelectTrigger><SelectContent><SelectItem value={ALL}>All statuses</SelectItem><SelectItem value="available">Available</SelectItem><SelectItem value="applied">Applied</SelectItem><SelectItem value="damaged">Damaged</SelectItem></SelectContent></Select>}
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="stamps"><Stamp className="mr-1.5 h-4 w-4" />Stamps</TabsTrigger>
          <TabsTrigger value="removals"><Tag className="mr-1.5 h-4 w-4" />Factory Removals</TabsTrigger>
        </TabsList>

        <TabsContent value="stamps" className="mt-4">
          <div className="rounded-lg border"><Table><TableHeader className="erp-table-header"><TableRow><TableHead>Serial</TableHead><TableHead>Product</TableHead><TableHead>Batch</TableHead><TableHead>Status</TableHead><TableHead>Applied Date</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>
              {stamps.rows.map((s) => { const badge = STAMP_STATUS[s.status] ?? STAMP_STATUS.available; return (
                <TableRow key={s.id} className="erp-table-row">
                  <TableCell className="font-mono text-xs">{s.stamp_number}</TableCell>
                  <TableCell className="font-medium">{s.product_name ?? s.product_id ?? '—'}</TableCell>
                  <TableCell>{s.batch_lot ?? '—'}</TableCell>
                  <TableCell><Badge variant={badge.variant}>{badge.label}</Badge></TableCell>
                  <TableCell className="whitespace-nowrap text-xs">{s.applied_at?.slice(0, 10) ?? '—'}</TableCell>
                  <TableCell className="text-right">{hasPermission('apply_excise_stamps') && s.status === 'available' && <ApplyStampBtn id={s.id} />}</TableCell>
                </TableRow>
              ); })}
              {!stamps.rows.length && <TableRow><TableCell colSpan={6} className="py-12 text-center text-sm text-muted-foreground">{stamps.isLoading ? 'Loading...' : 'No stamps.'}</TableCell></TableRow>}
            </TableBody></Table></div>
          <LoadMore hasNextPage={stamps.hasNextPage} isFetchingNextPage={stamps.isFetchingNextPage} fetchNextPage={stamps.fetchNextPage} loaded={stamps.rows.length} total={stamps.total} noun="stamps" />
        </TabsContent>

        <TabsContent value="removals" className="mt-4">
          <div className="rounded-lg border"><Table><TableHeader className="erp-table-header"><TableRow><TableHead>Date</TableHead><TableHead>Product</TableHead><TableHead>Qty</TableHead><TableHead>Stamp Serial</TableHead><TableHead>Destination</TableHead></TableRow></TableHeader>
            <TableBody>
              {removals.rows.map((r) => (
                <TableRow key={r.id} className="erp-table-row">
                  <TableCell className="whitespace-nowrap text-xs">{r.removal_date?.slice(0, 10) ?? '—'}</TableCell>
                  <TableCell className="font-medium">{r.product_name ?? r.product_id ?? '—'}</TableCell>
                  <TableCell className="tabular-nums">{r.quantity}</TableCell>
                  <TableCell className="font-mono text-xs">{r.stamp_serial ?? '—'}</TableCell>
                  <TableCell>{r.destination ?? '—'}</TableCell>
                </TableRow>
              ))}
              {!removals.rows.length && <TableRow><TableCell colSpan={5} className="py-12 text-center text-sm text-muted-foreground">{removals.isLoading ? 'Loading...' : 'No removals.'}</TableCell></TableRow>}
            </TableBody></Table></div>
          <LoadMore hasNextPage={removals.hasNextPage} isFetchingNextPage={removals.isFetchingNextPage} fetchNextPage={removals.fetchNextPage} loaded={removals.rows.length} total={removals.total} noun="removals" />
        </TabsContent>
      </Tabs>

      <Dialog open={dialog?.type === 'stamps'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="sm:max-w-lg"><DialogHeader><DialogTitle>New Excise Stamp</DialogTitle><DialogDescription>Register a new excise stamp.</DialogDescription></DialogHeader>
          <StampForm onDone={() => setDialog(null)} onCancel={() => setDialog(null)} /></DialogContent></Dialog>
      <Dialog open={dialog?.type === 'removals'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="sm:max-w-lg"><DialogHeader><DialogTitle>New Factory Removal</DialogTitle><DialogDescription>Record a product leaving the factory.</DialogDescription></DialogHeader>
          <RemovalForm onDone={() => setDialog(null)} onCancel={() => setDialog(null)} /></DialogContent></Dialog>
    </div>
  );
}

function ApplyStampBtn({ id }: { id: string }) {
  const apply = useApplyExciseStamp();
  return <Button size="sm" variant="outline" aria-label="Apply stamp" onClick={(e) => { e.stopPropagation(); apply.mutate({ id }, { onSuccess: () => toast.success('Stamp applied'), onError: (err) => toast.error(errorMessage(err)) }); }}><Stamp className="mr-1 h-3 w-3" />Apply</Button>;
}

function StampForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const create = useCreateExciseStamp();
  const [form, setForm] = useState({ stamp_number: '', product_id: '', batch_lot: '', company_id: null as string | null, branch_id: null as string | null });
  const submit = async (e: React.FormEvent) => { e.preventDefault(); try { await create.mutateAsync({ product_id: form.product_id.trim(), stamp_number: form.stamp_number.trim(), batch_lot: form.batch_lot.trim() || undefined }); toast.success('Stamp registered'); onDone(); } catch (err) { toast.error(errorMessage(err)); } };
  return (<form onSubmit={submit} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-1.5"><Label htmlFor="es-stamp">Stamp Number</Label><Input id="es-stamp" required value={form.stamp_number} onChange={(e) => setForm((f) => ({ ...f, stamp_number: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="es-product">Product ID</Label><Input id="es-product" required value={form.product_id} onChange={(e) => setForm((f) => ({ ...f, product_id: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="es-batch">Batch / Lot</Label><Input id="es-batch" value={form.batch_lot} onChange={(e) => setForm((f) => ({ ...f, batch_lot: e.target.value }))} /></div></div><CompanyBranchSelect companyId={form.company_id} onCompanyChange={(id) => setForm((f) => ({ ...f, company_id: id }))} branchId={form.branch_id} onBranchChange={(id) => setForm((f) => ({ ...f, branch_id: id }))} showBranch /><div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={create.isPending}>{create.isPending ? 'Registering...' : 'Register'}</Button></div></form>);
}

function RemovalForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const create = useCreateExciseRemoval();
  const [form, setForm] = useState({ product_id: '', quantity: '', stamp_serial: '', destination: '', removal_date: '' });
  const submit = async (e: React.FormEvent) => { e.preventDefault(); try { await create.mutateAsync({ product_id: form.product_id.trim(), quantity: Number(form.quantity) || 1, stamp_serial: form.stamp_serial.trim() || undefined, destination: form.destination.trim() || undefined, removal_date: form.removal_date || undefined }); toast.success('Removal recorded'); onDone(); } catch (err) { toast.error(errorMessage(err)); } };
  return (<form onSubmit={submit} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-1.5"><Label htmlFor="er-prod">Product ID</Label><Input id="er-prod" required value={form.product_id} onChange={(e) => setForm((f) => ({ ...f, product_id: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="er-qty">Quantity</Label><Input id="er-qty" type="number" min={1} required value={form.quantity} onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="er-stamp">Stamp Serial</Label><Input id="er-stamp" value={form.stamp_serial} onChange={(e) => setForm((f) => ({ ...f, stamp_serial: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="er-dest">Destination</Label><Input id="er-dest" value={form.destination} onChange={(e) => setForm((f) => ({ ...f, destination: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="er-date">Removal Date</Label><DateInput id="er-date" value={form.removal_date} onChange={(e) => setForm((f) => ({ ...f, removal_date: e.target.value }))} /></div></div><div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={create.isPending}>{create.isPending ? 'Recording...' : 'Record'}</Button></div></form>);
}
