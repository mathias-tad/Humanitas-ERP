import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, CalendarCheck, CheckCircle2, FileText, Loader2, Pencil, Plus, ScanLine, Search } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { BarcodeScanDialog } from '@/components/platform/BarcodeScanDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DateInput } from '@/components/ui/date-input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/errors';
import { formatEtb, useAccountingAccounts, type AccountRow } from '@/hooks/useAccounting';
import {
  ASSET_STATE_LABEL, lastMonthEnd, methodLabel, useAssetBillLines, useAssetCategories, useAssetMutations, useAssetReport, useAssets,
  type AssetCategory, type AssetDetail, type AssetMethod, type AssetState,
} from '@/hooks/useFixedAssets';

const todayIso = () => new Date().toISOString().slice(0, 10);

export function AssetStateBadge({ state }: { state: AssetState }) {
  const cls: Record<AssetState, string> = {
    draft: 'border-border text-muted-foreground',
    running: 'border-primary text-primary',
    closed: 'border-success text-success-foreground',
    disposed: 'border-border bg-muted text-muted-foreground',
    cancelled: 'border-border text-muted-foreground',
  };
  return <Badge variant="outline" className={cls[state]}>{ASSET_STATE_LABEL[state]}</Badge>;
}

/** An account picker limited to some account types. */
export function AccountSelect({ id, value, onChange, accounts, placeholder = 'Choose an account', disabled }: {
  id?: string; value: string; onChange: (v: string) => void; accounts: AccountRow[]; placeholder?: string; disabled?: boolean;
}) {
  return (
    <Select value={value || undefined} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger id={id}><SelectValue placeholder={placeholder} /></SelectTrigger>
      <SelectContent>
        {accounts.map((a) => <SelectItem key={a.id} value={a.id}>{a.code} · {a.name}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

/**
 * Fixed assets (/accounting/assets): the register with its totals, monthly depreciation posting,
 * assets from vendor bills, the categories (with the Ethiopian tax rates as starters) and the
 * register report checked against the ledger.
 */
export default function FixedAssetsPage() {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const canManage = hasPermission('manage_fixed_assets');
  const canPost = hasPermission('post_asset_depreciation');
  const canReports = hasPermission('view_accounting_reports');
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [state, setState] = useState('all');
  const [categoryId, setCategoryId] = useState('all');
  const list = useAssets({ q: search || undefined, state: state === 'all' ? undefined : state, category_id: categoryId === 'all' ? undefined : categoryId });
  const categories = useAssetCategories();
  const [scanOpen, setScanOpen] = useState(false);
  const [postOpen, setPostOpen] = useState(false);
  const [billOpen, setBillOpen] = useState(false);
  const t = list.data?.totals;

  const onScanned = async (code: string) => {
    try {
      const a = await api.get<AssetDetail>(`/accounting/assets/lookup?code=${encodeURIComponent(code)}`);
      navigate(`/accounting/assets/${a.id}`);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <div className="space-y-5 p-6">
      <PageHeader
        title="Fixed Assets"
        description="The asset register: cost, depreciation posted every month, book value, sales and scrapping."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setScanOpen(true)}><ScanLine className="mr-1.5 h-4 w-4" /> Scan tag</Button>
            {canPost && <Button variant="outline" onClick={() => setPostOpen(true)}><CalendarCheck className="mr-1.5 h-4 w-4" /> Post depreciation</Button>}
            {canManage && <Button variant="outline" onClick={() => setBillOpen(true)}><FileText className="mr-1.5 h-4 w-4" /> From vendor bill</Button>}
            {canManage && <Button onClick={() => navigate('/accounting/assets/new')}><Plus className="mr-1.5 h-4 w-4" /> New asset</Button>}
          </div>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Cost" value={t ? formatEtb(t.cost) : '…'} />
        <Kpi label="Accumulated depreciation" value={t ? formatEtb(t.accumulated) : '…'} />
        <Kpi label="Book value" value={t ? formatEtb(t.book_value) : '…'} strong />
        <Kpi
          label="Waiting"
          value={t ? `${t.due_lines} month(s) to post · ${t.drafts} draft(s)` : '…'}
          tone={t && t.due_lines > 0 ? 'warning' : undefined}
        />
      </div>

      <Tabs defaultValue="assets">
        <TabsList>
          <TabsTrigger value="assets">Assets</TabsTrigger>
          <TabsTrigger value="categories">Categories</TabsTrigger>
          {canReports && <TabsTrigger value="report">Register report</TabsTrigger>}
        </TabsList>

        <TabsContent value="assets" className="space-y-3 pt-2">
          <div className="flex flex-wrap items-center gap-2">
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setSearch(q.trim()); }}>
              <Input className="w-72" placeholder="Search code, name, serial, location, custodian" value={q} onChange={(e) => setQ(e.target.value)} />
              <Button type="submit" variant="outline" size="icon" aria-label="Search" title="Search"><Search className="h-4 w-4" /></Button>
            </form>
            <Select value={state} onValueChange={setState}>
              <SelectTrigger className="w-44" aria-label="State"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All but cancelled</SelectItem>
                <SelectItem value="active">In the register</SelectItem>
                {(Object.keys(ASSET_STATE_LABEL) as AssetState[]).map((s) => <SelectItem key={s} value={s}>{ASSET_STATE_LABEL[s]}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={categoryId} onValueChange={setCategoryId}>
              <SelectTrigger className="w-64" aria-label="Category"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All categories</SelectItem>
                {(categories.data ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Code</TableHead>
                  <TableHead>Asset</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Acquired</TableHead>
                  <TableHead className="text-right">Cost</TableHead>
                  <TableHead className="text-right">Depreciated</TableHead>
                  <TableHead className="text-right">Book value</TableHead>
                  <TableHead>State</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.isLoading && <TableRow><TableCell colSpan={8}><Loader2 className="h-4 w-4 animate-spin" /></TableCell></TableRow>}
                {!list.isLoading && !list.data?.data.length && (
                  <TableRow><TableCell colSpan={8} className="py-8 text-center text-sm text-muted-foreground">
                    No assets yet. Add one, or make assets of the lines of a posted vendor bill.
                  </TableCell></TableRow>
                )}
                {list.data?.data.map((a) => (
                  <TableRow key={a.id} className="cursor-pointer" onClick={() => navigate(`/accounting/assets/${a.id}`)}>
                    <TableCell className="font-mono text-xs">{a.code}</TableCell>
                    <TableCell>
                      <div className="font-medium">{a.name}</div>
                      <div className="text-xs text-muted-foreground">{[a.serial_number, a.location, a.custodian_name].filter(Boolean).join(' · ')}</div>
                    </TableCell>
                    <TableCell className="text-sm">{a.category_name}</TableCell>
                    <TableCell className="text-sm">{a.acquisition_date}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatEtb(a.cost, false)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatEtb(a.accumulated, false)}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">{formatEtb(a.book_value, false)}</TableCell>
                    <TableCell><AssetStateBadge state={a.state} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="categories" className="pt-2">
          <CategoriesTab categories={categories.data ?? []} loading={categories.isLoading} canManage={canManage} />
        </TabsContent>

        {canReports && (
          <TabsContent value="report" className="pt-2">
            <ReportTab />
          </TabsContent>
        )}
      </Tabs>

      <BarcodeScanDialog open={scanOpen} onOpenChange={setScanOpen} onDetected={onScanned} title="Open an asset by its tag" />
      {postOpen && <PostDepreciationDialog onClose={() => setPostOpen(false)} />}
      {billOpen && <FromBillDialog categories={(categories.data ?? []).filter((c) => c.is_active)} onClose={() => setBillOpen(false)} />}
    </div>
  );
}

function Kpi({ label, value, strong, tone }: { label: string; value: string; strong?: boolean; tone?: 'warning' }) {
  return (
    <div className={`rounded-lg border bg-card p-4 ${tone === 'warning' ? 'border-warning' : ''}`}>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`mt-1 tabular-nums ${strong ? 'text-xl font-bold' : 'text-lg font-semibold'}`}>{value}</div>
    </div>
  );
}

function PostDepreciationDialog({ onClose }: { onClose: () => void }) {
  const m = useAssetMutations();
  const [upTo, setUpTo] = useState(lastMonthEnd());
  const run = async () => {
    try {
      const r = await m.postDepreciation.mutateAsync({ up_to: upTo });
      if (r.problems.length) toast.warning(`${r.posted} month(s) posted; ${r.problems.length} asset(s) not: ${r.problems[0].code} ${r.problems[0].problem}`);
      else toast.success(r.posted ? `${r.posted} month(s) of depreciation posted` : 'Nothing was due');
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Post depreciation</DialogTitle>
          <DialogDescription>Every depreciating asset's months that end on or before this date are posted, one entry per asset and month.</DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="dep-up-to">Up to</Label>
          <DateInput id="dep-up-to" value={upTo} max={todayIso()} onChange={(e) => setUpTo(e.target.value)} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={run} disabled={m.postDepreciation.isPending || !upTo}>
            {m.postDepreciation.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />} Post
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function FromBillDialog({ categories, onClose }: { categories: AssetCategory[]; onClose: () => void }) {
  const navigate = useNavigate();
  const m = useAssetMutations();
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const lines = useAssetBillLines(search, true);
  const [lineId, setLineId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const chosen = lines.data?.find((l) => l.id === lineId);
  const create = async () => {
    try {
      const a = await m.fromBillLine.mutateAsync({ bill_line_id: lineId, category_id: categoryId });
      toast.success(`${a.code} made from ${a.bill_name}; the bill moves to the asset account at the next posting run`);
      navigate(`/accounting/assets/${a.id}`);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Asset from a vendor bill</DialogTitle>
          <DialogDescription>Pick a line of a posted bill: it becomes a draft asset at its cost before VAT, and the bill's entry moves that line from expenses to the asset account.</DialogDescription>
        </DialogHeader>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setSearch(q.trim()); }}>
          <Input placeholder="Search bill number, vendor, product or line" value={q} onChange={(e) => setQ(e.target.value)} />
          <Button type="submit" variant="outline" size="icon" aria-label="Search" title="Search"><Search className="h-4 w-4" /></Button>
        </form>
        <div className="max-h-72 overflow-y-auto rounded-md border">
          {lines.isLoading && <div className="p-4"><Loader2 className="h-4 w-4 animate-spin" /></div>}
          {!lines.isLoading && !lines.data?.length && <p className="p-4 text-sm text-muted-foreground">No posted bill line without an asset found.</p>}
          {lines.data?.map((l) => (
            <button
              key={l.id}
              type="button"
              onClick={() => setLineId(l.id)}
              className={`flex w-full items-center justify-between gap-3 border-b px-3 py-2 text-left text-sm last:border-b-0 ${l.id === lineId ? 'bg-accent' : 'hover:bg-muted/50'}`}
            >
              <span>
                <span className="font-medium">{l.name || l.product_name}</span>
                <span className="block text-xs text-muted-foreground">{l.bill_name} · {l.bill_date} · {l.vendor_name ?? 'No vendor'}{l.quantity !== 1 ? ` · qty ${l.quantity}` : ''}</span>
              </span>
              <span className="tabular-nums">{formatEtb(l.cost)}</span>
            </button>
          ))}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="bill-asset-category">Category</Label>
          <Select value={categoryId || undefined} onValueChange={setCategoryId}>
            <SelectTrigger id="bill-asset-category"><SelectValue placeholder="Choose a category" /></SelectTrigger>
            <SelectContent>
              {categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name} ({methodLabel({ ...c, rate: c.rate })})</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={create} disabled={!chosen || !categoryId || m.fromBillLine.isPending}>
            {m.fromBillLine.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />} Make the asset
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CategoriesTab({ categories, loading, canManage }: { categories: AssetCategory[]; loading: boolean; canManage: boolean }) {
  const [editing, setEditing] = useState<AssetCategory | 'new' | null>(null);
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Starter categories use the Ethiopian income tax rates (buildings 5%, computers 20%, other assets 15% straight line); change them to your own policy.
        </p>
        {canManage && <Button variant="outline" onClick={() => setEditing('new')}><Plus className="mr-1.5 h-4 w-4" /> New category</Button>}
      </div>
      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Category</TableHead>
              <TableHead>Depreciation</TableHead>
              <TableHead>Asset account</TableHead>
              <TableHead>Accumulated</TableHead>
              <TableHead>Expense</TableHead>
              <TableHead className="text-right">Assets</TableHead>
              {canManage && <TableHead className="w-10" />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading && <TableRow><TableCell colSpan={7}><Loader2 className="h-4 w-4 animate-spin" /></TableCell></TableRow>}
            {!loading && !categories.length && (
              <TableRow><TableCell colSpan={7} className="py-6 text-center text-sm text-muted-foreground">Set up Accounting first (Accounting -&gt; Settings); the starter categories appear then.</TableCell></TableRow>
            )}
            {categories.map((c) => (
              <TableRow key={c.id} className={c.is_active ? '' : 'opacity-60'}>
                <TableCell className="font-medium">{c.name}{!c.is_active && <span className="ml-2 text-xs text-muted-foreground">archived</span>}</TableCell>
                <TableCell className="text-sm">{methodLabel(c)}</TableCell>
                <TableCell className="text-sm">{c.asset_account_code} {c.asset_account_name}</TableCell>
                <TableCell className="text-sm">{c.depreciation_account_code} {c.depreciation_account_name}</TableCell>
                <TableCell className="text-sm">{c.expense_account_code} {c.expense_account_name}</TableCell>
                <TableCell className="text-right tabular-nums">{c.asset_count}</TableCell>
                {canManage && (
                  <TableCell>
                    <Button variant="ghost" size="icon" aria-label={`Edit ${c.name}`} title="Edit category" onClick={() => setEditing(c)}><Pencil className="h-4 w-4" /></Button>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {editing && <CategoryDialog category={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function CategoryDialog({ category, onClose }: { category: AssetCategory | null; onClose: () => void }) {
  const m = useAssetMutations();
  const accounts = useAccountingAccounts({ active: 'active' });
  const all = useMemo(() => accounts.data?.data ?? [], [accounts.data]);
  const assetAccounts = useMemo(() => all.filter((a) => a.account_type === 'asset_fixed' || a.account_type === 'asset_non_current'), [all]);
  const expenseAccounts = useMemo(() => all.filter((a) => /^expense/.test(a.account_type)), [all]);
  const [f, setF] = useState({
    name: category?.name ?? '',
    method: (category?.method ?? 'linear') as AssetMethod,
    basis: category?.life_months ? 'life' : 'rate',
    rate: category?.rate ? String(Number(category.rate)) : '15',
    life: category?.life_months ? String(category.life_months) : '60',
    asset: category?.asset_account_id ?? '',
    dep: category?.depreciation_account_id ?? '',
    exp: category?.expense_account_id ?? '',
    active: category?.is_active ?? true,
  });
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const save = async () => {
    const useLife = f.method === 'linear' && f.basis === 'life';
    try {
      await m.saveCategory.mutateAsync({
        id: category?.id,
        body: {
          name: f.name.trim(), method: f.method,
          rate: useLife ? null : Number(f.rate),
          life_months: useLife ? Number(f.life) : null,
          asset_account_id: f.asset, depreciation_account_id: f.dep, expense_account_id: f.exp, is_active: f.active,
        },
      });
      toast.success(category ? 'Category saved' : 'Category added');
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>{category ? `Edit ${category.name}` : 'New asset category'}</DialogTitle></DialogHeader>
        <div className="grid gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="cat-name">Name</Label>
            <Input id="cat-name" value={f.name} onChange={(e) => set({ name: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="cat-method">Method</Label>
              <Select value={f.method} onValueChange={(v) => set({ method: v as AssetMethod })}>
                <SelectTrigger id="cat-method"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="linear">Straight line</SelectItem>
                  <SelectItem value="degressive">Declining balance</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {f.method === 'linear' && (
              <div className="space-y-1.5">
                <Label htmlFor="cat-basis">Based on</Label>
                <Select value={f.basis} onValueChange={(v) => set({ basis: v })}>
                  <SelectTrigger id="cat-basis"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="rate">A yearly rate</SelectItem>
                    <SelectItem value="life">A useful life</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
          {f.method === 'linear' && f.basis === 'life' ? (
            <div className="space-y-1.5">
              <Label htmlFor="cat-life">Useful life (months)</Label>
              <Input id="cat-life" type="number" min={1} max={1200} value={f.life} onChange={(e) => set({ life: e.target.value })} />
            </div>
          ) : (
            <div className="space-y-1.5">
              <Label htmlFor="cat-rate">Yearly rate (%)</Label>
              <Input id="cat-rate" type="number" min={0.001} max={100} step="0.001" value={f.rate} onChange={(e) => set({ rate: e.target.value })} />
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="cat-asset">Asset account</Label>
            <AccountSelect id="cat-asset" value={f.asset} onChange={(v) => set({ asset: v })} accounts={assetAccounts} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cat-dep">Accumulated depreciation account</Label>
            <AccountSelect id="cat-dep" value={f.dep} onChange={(v) => set({ dep: v })} accounts={assetAccounts} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cat-exp">Depreciation expense account</Label>
            <AccountSelect id="cat-exp" value={f.exp} onChange={(v) => set({ exp: v })} accounts={expenseAccounts} />
          </div>
          {category && (
            <div className="flex items-center justify-between">
              <Label htmlFor="cat-active">Active</Label>
              <Switch id="cat-active" checked={f.active} onCheckedChange={(v) => set({ active: v })} />
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={!f.name.trim() || !f.asset || !f.dep || !f.exp || m.saveCategory.isPending}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ReportTab() {
  const [from, setFrom] = useState(`${todayIso().slice(0, 4)}-01-01`);
  const [to, setTo] = useState(todayIso());
  const r = useAssetReport({ from, to });
  const d = r.data;
  const money = (v: number) => formatEtb(v, false);
  const check = d?.ledger_check;
  const agrees = check && check.cost_difference === 0 && check.depreciation_difference === 0;
  const months = useMemo(() => [...new Set((d?.forecast ?? []).map((f) => f.month))], [d]);
  const forecastCats = useMemo(() => [...new Set((d?.forecast ?? []).map((f) => f.category_name))], [d]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1.5"><Label htmlFor="far-from">From</Label><DateInput id="far-from" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
        <div className="space-y-1.5"><Label htmlFor="far-to">To</Label><DateInput id="far-to" value={to} onChange={(e) => setTo(e.target.value)} /></div>
      </div>
      {r.isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
      {d && (
        <>
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Category</TableHead>
                  <TableHead className="text-right">Cost at start</TableHead>
                  <TableHead className="text-right">Additions</TableHead>
                  <TableHead className="text-right">Disposals</TableHead>
                  <TableHead className="text-right">Cost at end</TableHead>
                  <TableHead className="text-right">Depreciation at start</TableHead>
                  <TableHead className="text-right">For the period</TableHead>
                  <TableHead className="text-right">On disposals</TableHead>
                  <TableHead className="text-right">Depreciation at end</TableHead>
                  <TableHead className="text-right">Book value at end</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {[...d.categories, d.total].map((c, i) => (
                  <TableRow key={c.category_id || `total-${i}`} className={c.category_id ? '' : 'bg-muted/50 font-semibold'}>
                    <TableCell>{c.category_name}{c.category_id ? <span className="ml-1 text-xs text-muted-foreground">({c.count})</span> : null}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(c.cost_open)}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(c.additions)}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(-c.cost_disposed)}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(c.cost_close)}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(c.dep_open)}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(c.dep_period)}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(-c.dep_disposed)}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(c.dep_close)}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">{money(c.book_close)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {check && (
            <div className={`flex items-start gap-2 rounded-lg border p-3 text-sm ${agrees ? 'border-success' : 'border-warning'}`}>
              {agrees ? <CheckCircle2 className="mt-0.5 h-4 w-4 text-success-foreground" /> : <AlertTriangle className="mt-0.5 h-4 w-4 text-warning-foreground" />}
              <div>
                <div className="font-medium">{agrees ? 'The register agrees with the ledger' : 'The register and the ledger differ'}</div>
                <div className="text-muted-foreground">
                  Cost: register {money(check.register_cost)}, ledger {money(check.ledger_cost)}. Depreciation: register {money(check.register_depreciation)}, ledger {money(check.ledger_depreciation)}.
                  {!agrees && ' Usually opening balances not posted, entries made by hand on these accounts, or depreciation not posted yet.'}
                </div>
              </div>
            </div>
          )}

          <div className="space-y-2">
            <h3 className="text-sm font-semibold">Planned depreciation, next 12 months</h3>
            {!months.length ? <p className="text-sm text-muted-foreground">Nothing planned.</p> : (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Category</TableHead>
                      {months.map((mo) => <TableHead key={mo} className="text-right">{mo}</TableHead>)}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {forecastCats.map((cat) => (
                      <TableRow key={cat}>
                        <TableCell>{cat}</TableCell>
                        {months.map((mo) => {
                          const v = d.forecast.find((x) => x.month === mo && x.category_name === cat);
                          return <TableCell key={mo} className="text-right tabular-nums">{v ? money(v.amount) : '—'}</TableCell>;
                        })}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-semibold">Disposals in the period</h3>
            {!d.disposals.length ? <p className="text-sm text-muted-foreground">None.</p> : (
              <div className="rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Asset</TableHead><TableHead>Date</TableHead><TableHead>How</TableHead>
                      <TableHead className="text-right">Book value</TableHead><TableHead className="text-right">Sold for</TableHead><TableHead className="text-right">Gain / loss</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {d.disposals.map((x) => (
                      <TableRow key={x.id}>
                        <TableCell>{x.code} {x.name}</TableCell>
                        <TableCell>{x.date}</TableCell>
                        <TableCell>{x.type === 'sale' ? 'Sold' : 'Scrapped'}</TableCell>
                        <TableCell className="text-right tabular-nums">{money(Number(x.book_value))}</TableCell>
                        <TableCell className="text-right tabular-nums">{x.sale_amount === null ? '—' : money(x.sale_amount)}</TableCell>
                        <TableCell className={`text-right tabular-nums ${x.gain < 0 ? 'text-destructive' : ''}`}>{money(x.gain)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
