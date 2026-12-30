import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { AlertTriangle, ArrowLeft, Check, Loader2, Plus, Printer, RotateCcw, Trash2, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { DateInput } from '@/components/ui/date-input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import {
  formatEtb, useAccountingAccounts, useRevalueAsset, useRecordAssetUnits,
  useAssetMaintenance, useCreateAssetMaintenance, useAssetRevaluations, type MaintenanceRecord,
} from '@/hooks/useAccounting';
import {
  methodLabel, useAsset, useAssetCategories, useAssetMutations, type AssetDetail, type AssetInput, type AssetMethod,
} from '@/hooks/useFixedAssets';
import { AccountSelect, AssetStateBadge } from './FixedAssetsPage';

const todayIso = () => new Date().toISOString().slice(0, 10);

interface Form {
  name: string; category_id: string; acquisition_date: string; depreciation_start: string;
  cost: string; salvage_value: string; opening_depreciation: string;
  method: AssetMethod; basis: 'rate' | 'life'; rate: string; life_months: string;
  quantity: string; serial_number: string; location: string; custodian_name: string; warranty_until: string;
  counterpart_account_id: string; notes: string;
}

const emptyForm = (): Form => ({
  name: '', category_id: '', acquisition_date: todayIso(), depreciation_start: '', cost: '', salvage_value: '0', opening_depreciation: '0',
  method: 'linear', basis: 'rate', rate: '', life_months: '', quantity: '1', serial_number: '', location: '', custodian_name: '',
  warranty_until: '', counterpart_account_id: '', notes: '',
});

const fromAsset = (a: AssetDetail): Form => ({
  name: a.name, category_id: a.category_id, acquisition_date: a.acquisition_date, depreciation_start: a.depreciation_start,
  cost: String(a.cost), salvage_value: String(a.salvage_value), opening_depreciation: String(a.opening_depreciation),
  method: a.method, basis: a.life_months && a.method === 'linear' ? 'life' : 'rate', rate: a.rate === null ? '' : String(a.rate),
  life_months: a.life_months ? String(a.life_months) : '', quantity: String(a.quantity), serial_number: a.serial_number ?? '',
  location: a.location ?? '', custodian_name: a.custodian_name ?? '', warranty_until: a.warranty_until ?? '',
  counterpart_account_id: a.counterpart_account_id ?? '', notes: a.notes ?? '',
});

/** One fixed asset (/accounting/assets/:id, or /new): its value, its schedule and what was posted. */
export default function FixedAssetPage() {
  const { id } = useParams();
  const isNew = id === 'new';
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const canManage = hasPermission('manage_fixed_assets');
  const canDispose = hasPermission('dispose_fixed_assets');
  const canPost = hasPermission('post_asset_depreciation');
  const asset = useAsset(isNew ? undefined : id);
  const a = asset.data;
  const categories = useAssetCategories();
  const accounts = useAccountingAccounts({ active: 'active' });
  const m = useAssetMutations();
  const [f, setF] = useState<Form>(emptyForm);
  const [disposeOpen, setDisposeOpen] = useState(false);
  const [tagOpen, setTagOpen] = useState(false);
  const [revalueOpen, setRevalueOpen] = useState(false);
  const [unitsOpen, setUnitsOpen] = useState(false);
  const [maintOpen, setMaintOpen] = useState(false);
  const set = (p: Partial<Form>) => setF((x) => ({ ...x, ...p }));

  useEffect(() => { if (a) setF(fromAsset(a)); }, [a]);

  const editable = isNew || a?.state === 'draft';
  const describable = isNew || (a && !['disposed', 'cancelled'].includes(a.state));
  const category = categories.data?.find((c) => c.id === f.category_id);
  const paidFrom = useMemo(
    () => (accounts.data?.data ?? []).filter((x) => /^(asset_cash|asset_current|liability|equity)/.test(x.account_type)),
    [accounts.data],
  );

  const chooseCategory = (cid: string) => {
    const c = categories.data?.find((x) => x.id === cid);
    if (!c) return set({ category_id: cid });
    set({
      category_id: cid, method: c.method, basis: c.life_months && c.method === 'linear' ? 'life' : 'rate',
      rate: c.rate ? String(Number(c.rate)) : '', life_months: c.life_months ? String(c.life_months) : '',
    });
  };

  const body = (): Partial<AssetInput> => {
    const useLife = f.method === 'linear' && f.basis === 'life';
    const descriptive = {
      name: f.name.trim(), quantity: Number(f.quantity || 1), serial_number: f.serial_number || null, location: f.location || null,
      custodian_name: f.custodian_name || null, warranty_until: f.warranty_until || null, notes: f.notes || null,
    };
    if (!editable) return descriptive;
    return {
      ...descriptive, category_id: f.category_id, acquisition_date: f.acquisition_date, depreciation_start: f.depreciation_start || null,
      cost: Number(f.cost), salvage_value: Number(f.salvage_value || 0), opening_depreciation: Number(f.opening_depreciation || 0),
      method: f.method, rate: useLife ? null : Number(f.rate), life_months: useLife ? Number(f.life_months) : null,
      counterpart_account_id: a?.vendor_bill_id ? undefined : f.counterpart_account_id || null,
    };
  };

  const save = async () => {
    try {
      if (isNew) {
        const created = await m.create.mutateAsync(body() as AssetInput);
        toast.success(`${created.code} saved as a draft`);
        navigate(`/accounting/assets/${created.id}`, { replace: true });
      } else {
        await m.update.mutateAsync({ id: id!, body: body() });
        toast.success('Saved');
      }
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const act = async (fn: () => Promise<unknown>, done: string) => {
    try { await fn(); toast.success(done); } catch (e) { toast.error(errorMessage(e)); }
  };

  if (!isNew && asset.isLoading) return <div className="flex justify-center p-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  if (!isNew && !a) return <div className="p-6 text-sm text-muted-foreground">That asset was not found.</div>;

  const due = a?.lines.filter((l) => l.state === 'planned' && l.date <= todayIso()).length ?? 0;
  const valid = f.name.trim() && f.category_id && f.acquisition_date && Number(f.cost) > 0
    && (f.method === 'linear' && f.basis === 'life' ? Number(f.life_months) >= 1 : Number(f.rate) > 0);

  return (
    <div className="space-y-5 p-6">
      <PageHeader
        title={isNew ? 'New asset' : `${a!.code} · ${a!.name}`}
        badge={a ? <AssetStateBadge state={a.state} /> : undefined}
        breadcrumbs={[{ label: 'Fixed Assets', href: '/accounting/assets' }, { label: isNew ? 'New' : a!.code }]}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => navigate('/accounting/assets')}><ArrowLeft className="mr-1.5 h-4 w-4" /> Assets</Button>
            {a && <Button variant="outline" onClick={() => setTagOpen(true)}><Printer className="mr-1.5 h-4 w-4" /> Print tag</Button>}
            {a?.state === 'draft' && canManage && (
              <>
                <Button variant="outline" onClick={() => act(async () => { await m.remove.mutateAsync(a.id); navigate('/accounting/assets'); }, 'Draft deleted')}>
                  <Trash2 className="mr-1.5 h-4 w-4" /> Delete
                </Button>
                <Button onClick={() => act(() => m.confirm.mutateAsync(a.id), 'Confirmed: the depreciation schedule is made')}>
                  <Check className="mr-1.5 h-4 w-4" /> Confirm
                </Button>
              </>
            )}
            {a && ['running', 'closed'].includes(a.state) && canManage && a.posted_depreciation === 0 && (
              <Button variant="outline" onClick={() => act(() => m.toDraft.mutateAsync(a.id), 'Back to draft')}><RotateCcw className="mr-1.5 h-4 w-4" /> Back to draft</Button>
            )}
            {a?.state === 'running' && canPost && due > 0 && (
              <Button variant="outline" onClick={() => act(() => m.postDepreciation.mutateAsync({ asset_ids: [a.id] }), `${due} month(s) posted`)}>
                Post {due} month(s) due
              </Button>
            )}
            {a && ['running', 'closed'].includes(a.state) && canManage && (
              <Button variant="outline" onClick={() => setRevalueOpen(true)}>Revalue</Button>
            )}
            {a && (a.method as string) === 'units_of_production' && ['running'].includes(a.state) && canManage && (
              <Button variant="outline" onClick={() => setUnitsOpen(true)}>Record units</Button>
            )}
            {a && ['running', 'closed'].includes(a.state) && canDispose && (
              <Button variant="outline" onClick={() => setDisposeOpen(true)}>Sell or scrap</Button>
            )}
            {a?.state === 'disposed' && canDispose && (
              <Button variant="outline" onClick={() => act(() => m.undoDisposal.mutateAsync(a.id), 'Disposal undone')}><Undo2 className="mr-1.5 h-4 w-4" /> Undo disposal</Button>
            )}
          </div>
        }
      />

      {a?.needs_review && (
        <div className="flex items-start gap-2 rounded-lg border border-destructive p-3 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 text-destructive" />
          A depreciation entry of this asset was reversed in the journal: the register no longer matches the books for that month.
        </div>
      )}

      {a && (
        <div className="grid gap-3 sm:grid-cols-4">
          <Figure label="Cost" value={formatEtb(a.cost)} />
          <Figure label="Depreciated" value={formatEtb(a.accumulated)} />
          <Figure label="Book value" value={formatEtb(a.book_value)} strong />
          <Figure label={a.state === 'disposed' ? 'Disposed' : 'Next month to post'} value={a.state === 'disposed' ? `${a.disposal_date} · ${a.disposal_type === 'sale' ? `sold ${formatEtb(a.sale_amount)}` : 'scrapped'}` : a.next_depreciation ?? '—'} />
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="space-y-3 rounded-lg border p-4">
          <h3 className="text-sm font-semibold">Value and depreciation</h3>
          {!editable && <p className="text-xs text-muted-foreground">The value is fixed once the asset is confirmed{a && a.posted_depreciation === 0 ? ' (set it back to draft to change it)' : ' and depreciated'}.</p>}
          <div className="space-y-1.5">
            <Label htmlFor="asset-category">Category</Label>
            <Select value={f.category_id || undefined} onValueChange={chooseCategory} disabled={!editable || !canManage}>
              <SelectTrigger id="asset-category"><SelectValue placeholder="Choose a category" /></SelectTrigger>
              <SelectContent>
                {(categories.data ?? []).filter((c) => c.is_active || c.id === f.category_id).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
              </SelectContent>
            </Select>
            {category && <p className="text-xs text-muted-foreground">Posts on {category.asset_account_code}, {category.depreciation_account_code} and {category.expense_account_code}.</p>}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label htmlFor="asset-acq">Acquired on</Label>
              <DateInput id="asset-acq" value={f.acquisition_date} disabled={!editable || !canManage || !!a?.vendor_bill_id} onChange={(e) => set({ acquisition_date: e.target.value })} /></div>
            <div className="space-y-1.5"><Label htmlFor="asset-start">Depreciate from (month)</Label>
              <DateInput id="asset-start" value={f.depreciation_start || f.acquisition_date} disabled={!editable || !canManage} onChange={(e) => set({ depreciation_start: e.target.value })} /></div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5"><Label htmlFor="asset-cost">Cost</Label>
              <Input id="asset-cost" type="number" min={0.01} step="0.01" value={f.cost} disabled={!editable || !canManage || !!a?.vendor_bill_id} onChange={(e) => set({ cost: e.target.value })} /></div>
            <div className="space-y-1.5"><Label htmlFor="asset-salvage">Salvage value</Label>
              <Input id="asset-salvage" type="number" min={0} step="0.01" value={f.salvage_value} disabled={!editable || !canManage} onChange={(e) => set({ salvage_value: e.target.value })} /></div>
            <div className="space-y-1.5"><Label htmlFor="asset-opening" title="Depreciation already done before the asset came into these books">Already depreciated</Label>
              <Input id="asset-opening" type="number" min={0} step="0.01" value={f.opening_depreciation} disabled={!editable || !canManage} onChange={(e) => set({ opening_depreciation: e.target.value })} /></div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5"><Label htmlFor="asset-method">Method</Label>
              <Select value={f.method} onValueChange={(v) => set({ method: v as AssetMethod })} disabled={!editable || !canManage}>
                <SelectTrigger id="asset-method"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="linear">Straight line</SelectItem><SelectItem value="degressive">Declining balance</SelectItem></SelectContent>
              </Select></div>
            {f.method === 'linear' ? (
              <div className="space-y-1.5"><Label htmlFor="asset-basis">Based on</Label>
                <Select value={f.basis} onValueChange={(v) => set({ basis: v as 'rate' | 'life' })} disabled={!editable || !canManage}>
                  <SelectTrigger id="asset-basis"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="rate">Yearly rate</SelectItem><SelectItem value="life">Useful life</SelectItem></SelectContent>
                </Select></div>
            ) : <div />}
            {f.method === 'linear' && f.basis === 'life' ? (
              <div className="space-y-1.5"><Label htmlFor="asset-life">Months</Label>
                <Input id="asset-life" type="number" min={1} max={1200} value={f.life_months} disabled={!editable || !canManage} onChange={(e) => set({ life_months: e.target.value })} /></div>
            ) : (
              <div className="space-y-1.5"><Label htmlFor="asset-rate">Yearly rate (%)</Label>
                <Input id="asset-rate" type="number" min={0.001} max={100} step="0.001" value={f.rate} disabled={!editable || !canManage} onChange={(e) => set({ rate: e.target.value })} /></div>
            )}
          </div>
          {!a?.vendor_bill_id ? (
            <div className="space-y-1.5">
              <Label htmlFor="asset-paid">Paid from (optional)</Label>
              <AccountSelect id="asset-paid" value={f.counterpart_account_id} onChange={(v) => set({ counterpart_account_id: v })} accounts={paidFrom}
                placeholder="Not posted (already in the books)" disabled={!editable || !canManage} />
              <p className="text-xs text-muted-foreground">With an account, confirming posts the purchase: the asset account against this one (bank, payable, opening balance equity).</p>
            </div>
          ) : (
            <p className="text-sm">From vendor bill <span className="font-medium">{a.bill_name}</span>{a.partner_name ? ` (${a.partner_name})` : ''}: the bill posts it to the asset account.</p>
          )}
        </section>

        <section className="space-y-3 rounded-lg border p-4">
          <h3 className="text-sm font-semibold">Description</h3>
          <div className="space-y-1.5"><Label htmlFor="asset-name">Name</Label>
            <Input id="asset-name" value={f.name} disabled={!describable || !canManage} onChange={(e) => set({ name: e.target.value })} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label htmlFor="asset-serial">Serial number</Label>
              <Input id="asset-serial" value={f.serial_number} disabled={!describable || !canManage} onChange={(e) => set({ serial_number: e.target.value })} /></div>
            <div className="space-y-1.5"><Label htmlFor="asset-qty">Quantity</Label>
              <Input id="asset-qty" type="number" min={0.0001} value={f.quantity} disabled={!describable || !canManage} onChange={(e) => set({ quantity: e.target.value })} /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label htmlFor="asset-location">Location</Label>
              <Input id="asset-location" value={f.location} disabled={!describable || !canManage} onChange={(e) => set({ location: e.target.value })} /></div>
            <div className="space-y-1.5"><Label htmlFor="asset-custodian">Custodian</Label>
              <Input id="asset-custodian" value={f.custodian_name} disabled={!describable || !canManage} onChange={(e) => set({ custodian_name: e.target.value })} /></div>
          </div>
          <div className="space-y-1.5"><Label htmlFor="asset-warranty">Warranty until</Label>
            <DateInput id="asset-warranty" value={f.warranty_until} disabled={!describable || !canManage} onChange={(e) => set({ warranty_until: e.target.value })} /></div>
          <div className="space-y-1.5"><Label htmlFor="asset-notes">Notes</Label>
            <Textarea id="asset-notes" rows={3} value={f.notes} disabled={!describable || !canManage} onChange={(e) => set({ notes: e.target.value })} /></div>
          {canManage && describable && (
            <div className="flex justify-end">
              <Button onClick={save} disabled={!valid || m.create.isPending || m.update.isPending}>
                {(m.create.isPending || m.update.isPending) && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />} {isNew ? 'Save draft' : 'Save'}
              </Button>
            </div>
          )}
        </section>
      </div>

      {a && (
        <section className="space-y-2">
          <div className="flex items-baseline justify-between">
            <h3 className="text-sm font-semibold">Depreciation schedule</h3>
            <span className="text-xs text-muted-foreground">{methodLabel(a)}</span>
          </div>
          {!a.lines.length ? (
            <p className="text-sm text-muted-foreground">{a.state === 'draft' ? 'Confirm the asset to make its schedule.' : 'No schedule.'}</p>
          ) : (
            <div className="max-h-[480px] overflow-y-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>#</TableHead><TableHead>Month end</TableHead><TableHead className="text-right">Depreciation</TableHead>
                    <TableHead className="text-right">Cumulative</TableHead><TableHead className="text-right">Book value</TableHead><TableHead>Entry</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {a.lines.map((l) => (
                    <TableRow key={l.id} className={l.state === 'posted' ? '' : 'text-muted-foreground'}>
                      <TableCell>{l.sequence}</TableCell>
                      <TableCell>{l.date}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatEtb(l.amount, false)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatEtb(l.cumulative, false)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatEtb(l.book_value, false)}</TableCell>
                      <TableCell>
                        {l.entry_id ? (
                          <Link to={`/accounting/entries/${l.entry_id}`} className={`text-primary hover:underline ${l.entry_reversed ? 'line-through' : ''}`}>{l.entry_name}</Link>
                        ) : l.date <= todayIso() && a.state === 'running' ? <span className="text-warning-foreground">due</span> : 'planned'}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          {a.entries.length > 0 && (
            <p className="text-sm">
              Other entries:{' '}
              {a.entries.map((e, i) => (
                <span key={e.id}>
                  {i > 0 && ', '}
                  <Link to={`/accounting/entries/${e.id}`} className={`text-primary hover:underline ${e.reversed ? 'line-through' : ''}`}>{e.name}</Link>
                  {' '}({e.source_model === 'asset_acquisition' ? 'purchase' : 'disposal'})
                </span>
              ))}
            </p>
          )}
        </section>
      )}

      {a && (
        <Tabs defaultValue="maintenance">
          <TabsList>
            <TabsTrigger value="maintenance">Maintenance</TabsTrigger>
            <TabsTrigger value="revaluations">Revaluations</TabsTrigger>
          </TabsList>
          <TabsContent value="maintenance" className="pt-2">
            <MaintenanceTab assetId={a.id} canManage={canManage} onAdd={() => setMaintOpen(true)} />
          </TabsContent>
          <TabsContent value="revaluations" className="pt-2">
            <RevaluationsTab assetId={a.id} />
          </TabsContent>
        </Tabs>
      )}

      {a && disposeOpen && <DisposeDialog asset={a} onClose={() => setDisposeOpen(false)} />}
      {a && tagOpen && <TagDialog asset={a} onClose={() => setTagOpen(false)} />}
      {a && revalueOpen && <RevalueDialog asset={a} onClose={() => setRevalueOpen(false)} />}
      {a && unitsOpen && <RecordUnitsDialog asset={a} onClose={() => setUnitsOpen(false)} />}
      {a && maintOpen && <AddMaintenanceDialog assetId={a.id} onClose={() => setMaintOpen(false)} />}
    </div>
  );
}

function Figure({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`mt-0.5 tabular-nums ${strong ? 'text-lg font-bold' : 'font-semibold'}`}>{value}</div>
    </div>
  );
}

function DisposeDialog({ asset, onClose }: { asset: AssetDetail; onClose: () => void }) {
  const m = useAssetMutations();
  const accounts = useAccountingAccounts({ active: 'active' });
  const moneyAccounts = useMemo(
    () => (accounts.data?.data ?? []).filter((x) => /^(asset_cash|asset_receivable|asset_current)/.test(x.account_type)),
    [accounts.data],
  );
  const [type, setType] = useState<'sale' | 'scrap'>('sale');
  const [date, setDate] = useState(todayIso());
  const [price, setPrice] = useState('');
  const [account, setAccount] = useState('');
  const [notes, setNotes] = useState('');
  const run = async () => {
    try {
      await m.dispose.mutateAsync({
        id: asset.id, date, type, sale_amount: type === 'sale' ? Number(price) : undefined,
        proceeds_account_id: type === 'sale' ? account : undefined, notes: notes || undefined,
      });
      toast.success(type === 'sale' ? 'Sale posted with its gain or loss' : 'Scrapping posted');
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  const ok = date && (type === 'scrap' || (Number(price) > 0 && account));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Sell or scrap {asset.code}</DialogTitle>
          <DialogDescription>
            Depreciation of the months before is posted first; the month of the disposal is not depreciated. The cost and the depreciation leave the books,
            and the difference with the price is a gain or a loss.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label htmlFor="disp-type">What happened</Label>
              <Select value={type} onValueChange={(v) => setType(v as 'sale' | 'scrap')}>
                <SelectTrigger id="disp-type"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="sale">Sold</SelectItem><SelectItem value="scrap">Scrapped, lost or written off</SelectItem></SelectContent>
              </Select></div>
            <div className="space-y-1.5"><Label htmlFor="disp-date">Date</Label>
              <DateInput id="disp-date" value={date} max={todayIso()} onChange={(e) => setDate(e.target.value)} /></div>
          </div>
          {type === 'sale' && (
            <>
              <div className="space-y-1.5"><Label htmlFor="disp-price">Sold for (before VAT)</Label>
                <Input id="disp-price" type="number" min={0.01} step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} /></div>
              <div className="space-y-1.5"><Label htmlFor="disp-account">Money went to</Label>
                <AccountSelect id="disp-account" value={account} onChange={setAccount} accounts={moneyAccounts} /></div>
              {Number(price) > 0 && (
                <p className="text-sm">
                  Book value now {formatEtb(asset.book_value)}: {Number(price) >= asset.book_value ? 'gain' : 'loss'} of about {formatEtb(Math.abs(Number(price) - asset.book_value))} (before the months still to post).
                </p>
              )}
            </>
          )}
          <div className="space-y-1.5"><Label htmlFor="disp-notes">Notes</Label>
            <Textarea id="disp-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={run} disabled={!ok || m.dispose.isPending}>{m.dispose.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />} Post</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RevalueDialog({ asset, onClose }: { asset: AssetDetail; onClose: () => void }) {
  const revalue = useRevalueAsset();
  const [date, setDate] = useState(todayIso());
  const [newCost, setNewCost] = useState(String(asset.cost));
  const [newSalvage, setNewSalvage] = useState(String(asset.salvage_value));
  const [kind, setKind] = useState<'revaluation' | 'impairment'>('revaluation');
  const [reason, setReason] = useState('');
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Revalue {asset.code}</DialogTitle></DialogHeader>
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label htmlFor="rev-date">Date</Label><DateInput id="rev-date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="rev-kind">Kind</Label>
              <Select value={kind} onValueChange={(v) => setKind(v as 'revaluation' | 'impairment')}>
                <SelectTrigger id="rev-kind"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="revaluation">Revaluation</SelectItem><SelectItem value="impairment">Impairment</SelectItem></SelectContent>
              </Select></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label htmlFor="rev-cost">New cost</Label><Input id="rev-cost" type="number" min={0.01} step="0.01" value={newCost} onChange={(e) => setNewCost(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="rev-salvage">New salvage value</Label><Input id="rev-salvage" type="number" min={0} step="0.01" value={newSalvage} onChange={(e) => setNewSalvage(e.target.value)} /></div>
          </div>
          <div className="space-y-1.5"><Label htmlFor="rev-reason">Reason</Label><Textarea id="rev-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={!date || !Number(newCost) || revalue.isPending} onClick={async () => {
            try {
              await revalue.mutateAsync({ id: asset.id, body: { date, new_cost: newCost, new_salvage: newSalvage || undefined, kind, reason: reason.trim() || undefined } });
              toast.success('Asset revalued');
              onClose();
            } catch (e) { toast.error(errorMessage(e)); }
          }}>
            {revalue.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />} Revalue
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RecordUnitsDialog({ asset, onClose }: { asset: AssetDetail; onClose: () => void }) {
  const recordUnits = useRecordAssetUnits();
  const [units, setUnits] = useState('');
  const [date, setDate] = useState(todayIso());
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader><DialogTitle>Record units for {asset.code}</DialogTitle></DialogHeader>
        <div className="grid gap-3">
          <div className="space-y-1.5"><Label htmlFor="units-count">Units produced</Label><Input id="units-count" type="number" min={1} value={units} onChange={(e) => setUnits(e.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="units-date">Date</Label><DateInput id="units-date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={!Number(units) || recordUnits.isPending} onClick={async () => {
            try {
              await recordUnits.mutateAsync({ id: asset.id, body: { units: Number(units), date } });
              toast.success('Units recorded');
              onClose();
            } catch (e) { toast.error(errorMessage(e)); }
          }}>
            {recordUnits.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AddMaintenanceDialog({ assetId, onClose }: { assetId: string; onClose: () => void }) {
  const create = useCreateAssetMaintenance();
  const [mf, setMf] = useState({ date: todayIso(), description: '', cost: '', vendor: '', kind: 'corrective' as 'preventive' | 'corrective' | 'upgrade', next_date: '', notes: '' });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Add maintenance record</DialogTitle></DialogHeader>
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label htmlFor="mt-date">Date</Label><DateInput id="mt-date" value={mf.date} onChange={(e) => setMf({ ...mf, date: e.target.value })} /></div>
            <div className="space-y-1.5"><Label htmlFor="mt-kind">Kind</Label>
              <Select value={mf.kind} onValueChange={(v) => setMf({ ...mf, kind: v as typeof mf.kind })}>
                <SelectTrigger id="mt-kind"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="preventive">Preventive</SelectItem><SelectItem value="corrective">Corrective</SelectItem><SelectItem value="upgrade">Upgrade</SelectItem></SelectContent>
              </Select></div>
          </div>
          <div className="space-y-1.5"><Label htmlFor="mt-desc">Description</Label><Input id="mt-desc" value={mf.description} onChange={(e) => setMf({ ...mf, description: e.target.value })} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label htmlFor="mt-cost">Cost</Label><Input id="mt-cost" type="number" step="0.01" value={mf.cost} onChange={(e) => setMf({ ...mf, cost: e.target.value })} /></div>
            <div className="space-y-1.5"><Label htmlFor="mt-vendor">Vendor</Label><Input id="mt-vendor" value={mf.vendor} onChange={(e) => setMf({ ...mf, vendor: e.target.value })} /></div>
          </div>
          <div className="space-y-1.5"><Label htmlFor="mt-next">Next maintenance</Label><DateInput id="mt-next" value={mf.next_date} onChange={(e) => setMf({ ...mf, next_date: e.target.value })} /></div>
          <div className="space-y-1.5"><Label htmlFor="mt-notes">Notes</Label><Textarea id="mt-notes" rows={2} value={mf.notes} onChange={(e) => setMf({ ...mf, notes: e.target.value })} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={!mf.date || !mf.description.trim() || create.isPending} onClick={async () => {
            try {
              await create.mutateAsync({ assetId, body: { date: mf.date, description: mf.description.trim(), cost: mf.cost || undefined, vendor: mf.vendor.trim() || undefined, kind: mf.kind, next_date: mf.next_date || undefined, notes: mf.notes.trim() || undefined } });
              toast.success('Maintenance recorded');
              onClose();
            } catch (e) { toast.error(errorMessage(e)); }
          }}>
            {create.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function MaintenanceTab({ assetId, canManage, onAdd }: { assetId: string; canManage: boolean; onAdd: () => void }) {
  const maint = useAssetMaintenance(assetId);
  const rows = maint.data?.data ?? [];
  return (
    <div className="space-y-2">
      {canManage && (
        <div className="flex justify-end"><Button size="sm" onClick={onAdd}><Plus className="mr-1 h-3.5 w-3.5" /> Add</Button></div>
      )}
      {maint.isLoading && <div className="flex justify-center p-6"><Loader2 className="h-4 w-4 animate-spin" /></div>}
      {!maint.isLoading && !rows.length && <p className="text-sm text-muted-foreground">No maintenance records.</p>}
      {rows.length > 0 && (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead><TableHead>Kind</TableHead><TableHead>Description</TableHead>
                <TableHead className="text-right">Cost</TableHead><TableHead>Vendor</TableHead><TableHead>Next</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r: MaintenanceRecord) => (
                <TableRow key={r.id}>
                  <TableCell>{r.date}</TableCell>
                  <TableCell className="capitalize">{r.kind}</TableCell>
                  <TableCell>{r.description}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.cost ? formatEtb(r.cost) : '—'}</TableCell>
                  <TableCell>{r.vendor ?? '—'}</TableCell>
                  <TableCell>{r.next_date ?? '—'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

function RevaluationsTab({ assetId }: { assetId: string }) {
  const revals = useAssetRevaluations(assetId);
  return (
    <div className="space-y-2">
      {revals.isLoading && <div className="flex justify-center p-6"><Loader2 className="h-4 w-4 animate-spin" /></div>}
      {!revals.isLoading && !(revals.data ?? []).length && <p className="text-sm text-muted-foreground">No revaluations.</p>}
      {(revals.data ?? []).length > 0 && (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead><TableHead>Kind</TableHead><TableHead className="text-right">Previous cost</TableHead>
                <TableHead className="text-right">New cost</TableHead><TableHead>Reason</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(revals.data ?? []).map((r) => (
                <TableRow key={r.id}>
                  <TableCell>{r.date}</TableCell>
                  <TableCell className="capitalize">{r.kind}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatEtb(r.previous_cost)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatEtb(r.new_cost)}</TableCell>
                  <TableCell>{r.reason ?? '—'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

function TagDialog({ asset, onClose }: { asset: AssetDetail; onClose: () => void }) {
  const print = () => {
    const svg = document.getElementById('asset-tag-qr')?.outerHTML ?? '';
    const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] as string));
    const w = window.open('', '_blank', 'width=420,height=420');
    if (!w) return;
    w.document.write(`<html><head><title>${esc(asset.code)}</title><style>body{font-family:sans-serif;margin:8mm;color:black;background:white}
      .tag{display:flex;gap:4mm;align-items:center;border:1px solid black;padding:3mm;width:70mm}.c{font-weight:bold;font-size:12pt}.n{font-size:9pt}</style></head>
      <body><div class="tag">${svg}<div><div class="c">${esc(asset.code)}</div><div class="n">${esc(asset.name)}</div><div class="n">${esc(asset.serial_number ?? '')}</div></div></div></body></html>`);
    w.document.close();
    w.print();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader><DialogTitle>Asset tag</DialogTitle></DialogHeader>
        <div className="flex items-center gap-4 rounded-md border bg-card p-4">
          {/* Tags are printed black on white so any scanner reads them. */}
          <div className="rounded bg-background p-1"><QRCodeSVG id="asset-tag-qr" value={asset.code} size={96} level="M" /></div>
          <div>
            <div className="font-mono font-semibold">{asset.code}</div>
            <div className="text-sm">{asset.name}</div>
            {asset.serial_number && <div className="text-xs text-muted-foreground">{asset.serial_number}</div>}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Close</Button>
          <Button onClick={print}><Printer className="mr-1.5 h-4 w-4" /> Print</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
