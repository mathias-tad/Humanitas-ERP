import { useEffect, useRef, useState } from 'react';
import { BellOff, Download, MoreHorizontal, Pencil, Plus, Search, ShoppingCart, Sparkles, Trash2, Zap } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import { useSlot } from '@/lib/moduleSlots';
import { LoadMore } from '@/components/platform/InfiniteList';
import { EntityPicker } from '@/components/platform/EntityPicker';
import { useRecordDrawer } from '@/components/platform/RecordDrawer';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import { useInfiniteInventoryWarehouses } from '@/hooks/useInventory';
import {
  coverLabel, downloadReplenishmentCsv, routeLabel, ruleLabel, suggestionDiffers, useCreateRule, useDeleteRule, useInfiniteRules,
  useOrderReplenishment, useRuleCounts, useRuleSuggestions, useRunReplenishment, useSnoozeRule, useUpdateRule,
  type OrderResult, type ReorderRule, type RuleFilter, type RuleInput, type RuleRoute, type RuleTrigger,
} from '@/hooks/useReplenishment';
import { downloadReorderListCsv } from '@/hooks/useStockRoutes';
import '@/components/products/registerProductEntities';
import '@/components/inventory/registerInventoryEntities';

const ALL = '__all__';
type Tab = RuleFilter | 'suggestions';
const TABS: { value: Tab; label: string; count?: string }[] = [
  { value: 'to_order', label: 'To order', count: 'to_order' },
  { value: 'all', label: 'All rules', count: 'all_rules' },
  { value: 'snoozed', label: 'Snoozed', count: 'snoozed' },
  { value: 'suggestions', label: 'Suggestions' },
];
const qty = (v: unknown) => Number(v ?? 0).toLocaleString(undefined, { maximumFractionDigits: 2 });

/**
 * Replenishment (featureslist §2; Odoo Inventory -> Operations -> Replenishment, and more): what to
 * order to stay between each rule's minimum and maximum, from forecast and real demand; Order makes
 * the draft receipts and internal transfers.
 */
export default function ReplenishmentPage() {
  const { hasPermission } = useAuth();
  const drawer = useRecordDrawer();
  const [tab, setTab] = useState<Tab>('to_order');
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [warehouseId, setWarehouseId] = useState<string | undefined>(undefined);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<ReorderRule | 'new' | null>(null);
  const [prefill, setPrefill] = useState<RuleInput | null>(null);
  const [deleting, setDeleting] = useState<ReorderRule | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const warehouses = useInfiniteInventoryWarehouses({});

  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);
  useEffect(() => setSelected(new Set()), [tab, warehouseId, term]);

  const filters = { filter: tab === 'suggestions' ? 'all' as RuleFilter : tab, warehouse_id: warehouseId, search: term || undefined };
  const rules = useInfiniteRules(filters);
  const counts = useRuleCounts(warehouseId);
  const suggestions = useRuleSuggestions(warehouseId, tab === 'suggestions');
  const order = useOrderReplenishment();
  const run = useRunReplenishment();
  const snooze = useSnoozeRule();
  const update = useUpdateRule();
  const remove = useDeleteRule();
  const selectionActions = useSlot('inventory.replenishment.actions');
  const canOrder = hasPermission('order_replenishment');
  const canEdit = hasPermission('edit_reorder_rules');

  const ordered = (r: OrderResult) => {
    if (!r.transfers.length) return toast.info('Nothing needed ordering');
    toast.success(`${r.transfers.map((t) => t.name).join(', ')} created (${r.lines} line${r.lines === 1 ? '' : 's'})`, {
      action: r.transfers.length === 1 ? { label: 'Open', onClick: () => drawer.open({ type: 'transfer', mode: 'edit', id: r.transfers[0].id, title: `Transfer ${r.transfers[0].name}` }) } : undefined,
    });
    setSelected(new Set());
    setQuantities({});
  };
  const orderLines = async (ids: string[]) => {
    try {
      ordered(await order.mutateAsync(ids.map((id) => {
        const q = quantities[id];
        return q && Number(q) > 0 ? { id, quantity: Number(q) } : { id };
      })));
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  const orderAll = async () => {
    try {
      ordered(await run.mutateAsync(warehouseId));
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  const doSnooze = async (r: ReorderRule, period: 'day' | 'week' | 'month' | 'none') => {
    try {
      await snooze.mutateAsync({ id: r.id, period });
      toast.success(period === 'none' ? 'Snooze ended' : `Snoozed for a ${period}`);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  const applySuggestion = async (r: ReorderRule) => {
    if (!r.suggested) return;
    try {
      await update.mutateAsync({ id: r.id, input: { min_qty: r.suggested.min_qty, max_qty: r.suggested.max_qty } });
      toast.success(`${r.product_name}: min ${r.suggested.min_qty}, max ${r.suggested.max_qty}`);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  useShortcuts([
    ...(hasPermission('create_reorder_rules') ? [{ keys: 'n', description: 'New reordering rule', group: 'Replenishment', run: () => setEditing('new') }] : []),
    { keys: '/', description: 'Search', group: 'Replenishment', run: () => searchRef.current?.focus() },
  ]);

  const rows = rules.rows;
  const selectedNeeds = rows.filter((r) => selected.has(r.id) && r.route === 'buy').map((r) => ({
    product_id: r.product_id, warehouse_id: r.warehouse_id,
    quantity: quantities[r.id] && Number(quantities[r.id]) > 0 ? Number(quantities[r.id]) : Number(r.qty_to_order),
  }));
  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const toggle = (id: string) => setSelected((s) => {
    const next = new Set(s);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="Replenishment"
        description="What to order to keep every product between its minimum and maximum, from the forecast and real demand."
        actions={(
          <div className="flex flex-wrap gap-2">
            {hasPermission('export_reorder_rules') && (
              <Button variant="outline" onClick={() => downloadReplenishmentCsv(filters).catch((e) => toast.error(errorMessage(e)))}><Download className="mr-1 h-4 w-4" /> Export</Button>
            )}
            {hasPermission('export_reorder_rules') && (
              <Button variant="outline" onClick={() => downloadReorderListCsv(warehouseId).catch((e) => toast.error(errorMessage(e)))}><Download className="mr-1 h-4 w-4" /> Reorder list</Button>
            )}
            {canOrder && tab === 'to_order' && (
              <Button variant="outline" disabled={run.isPending || !Number(counts.data?.to_order ?? 0)} onClick={() => void orderAll()}><Zap className="mr-1 h-4 w-4" /> Order all</Button>
            )}
            {hasPermission('create_reorder_rules') && (
              <Button onClick={() => { setPrefill(null); setEditing('new'); }} title={shortcutHint('New reordering rule', 'n')}><Plus className="mr-1 h-4 w-4" /> New rule</Button>
            )}
          </div>
        )}
      />
      <ActiveScopeBanner />
      <div className="flex flex-wrap items-center gap-2">
        <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
          <TabsList>
            {TABS.map((t) => {
              const c = t.count ? Number(counts.data?.[t.count] ?? 0) : 0;
              return <TabsTrigger key={t.value} value={t.value}>{t.label}{c ? <span className="ml-1 tabular-nums text-muted-foreground">{c}</span> : null}</TabsTrigger>;
            })}
          </TabsList>
        </Tabs>
        <div className="relative w-full max-w-xs">
          <Search className="absolute left-2.5 top-2 h-4 w-4 text-muted-foreground" />
          <Input ref={searchRef} className="pl-8" placeholder="Product, SKU or supplier" aria-label="Search rules" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Select value={warehouseId ?? ALL} onValueChange={(v) => setWarehouseId(v === ALL ? undefined : v)}>
          <SelectTrigger className="w-44" aria-label="Warehouse"><SelectValue placeholder="Any warehouse" /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Any warehouse</SelectItem>
            {warehouses.rows.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}
          </SelectContent>
        </Select>
        {canOrder && selected.size > 0 && (
          <Button size="sm" disabled={order.isPending} onClick={() => void orderLines([...selected])}><ShoppingCart className="mr-1 h-4 w-4" /> Order selected ({selected.size})</Button>
        )}
        {/* Modules built on Inventory add their buttons here (Purchasing: requests for quotation for the selected "buy" rules). */}
        {selected.size > 0 && selectionActions.map(({ id, Component }) => (
          <Component key={id} needs={selectedNeeds} onDone={() => { setSelected(new Set()); setQuantities({}); }} />
        ))}
      </div>

      {tab === 'suggestions' ? (
        <div className="rounded-lg border">
          <Table>
            <TableHeader className="erp-table-header">
              <TableRow>
                <TableHead>Product</TableHead>
                <TableHead>Warehouse</TableHead>
                <TableHead className="text-right">On hand</TableHead>
                <TableHead className="text-right">Incoming</TableHead>
                <TableHead className="text-right">Outgoing</TableHead>
                <TableHead className="text-right">Forecast</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {(suggestions.data?.data ?? []).map((s) => (
                <TableRow key={`${s.product_id}-${s.warehouse_id}`} className="erp-table-row">
                  <TableCell>{s.product_name}{s.sku ? <span className="text-xs text-muted-foreground"> · {s.sku}</span> : null}</TableCell>
                  <TableCell>{s.warehouse_name}</TableCell>
                  <TableCell className="text-right tabular-nums">{qty(s.on_hand)}</TableCell>
                  <TableCell className="text-right tabular-nums">{qty(s.incoming)}</TableCell>
                  <TableCell className="text-right tabular-nums">{qty(s.outgoing)}</TableCell>
                  <TableCell className="text-right tabular-nums text-destructive">{qty(s.forecast)}</TableCell>
                  <TableCell className="text-right">
                    {hasPermission('create_reorder_rules') && (
                      <Button size="sm" variant="outline" onClick={() => {
                        setPrefill({ product_id: s.product_id, warehouse_id: s.warehouse_id, min_qty: 0, max_qty: s.qty_to_order });
                        setEditing('new');
                      }}><Plus className="mr-1 h-3.5 w-3.5" /> Add rule</Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {!(suggestions.data?.data ?? []).length && (
                <TableRow><TableCell colSpan={7} className="py-12 text-center text-sm text-muted-foreground">
                  {suggestions.isLoading ? 'Loading…' : 'Nothing is promised beyond its stock without a rule.'}
                </TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      ) : (
        <>
          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  {canOrder && (
                    <TableHead className="w-8">
                      <Checkbox aria-label="Select all" checked={allSelected} onCheckedChange={() => setSelected(allSelected ? new Set() : new Set(rows.filter((r) => r.qty_to_order > 0).map((r) => r.id)))} />
                    </TableHead>
                  )}
                  <TableHead>Product</TableHead>
                  <TableHead>Warehouse</TableHead>
                  <TableHead>Route</TableHead>
                  <TableHead>Rule</TableHead>
                  <TableHead className="text-right">On hand</TableHead>
                  <TableHead className="text-right">Forecast</TableHead>
                  <TableHead className="text-right">Daily use</TableHead>
                  <TableHead>Cover</TableHead>
                  <TableHead className="w-28 text-right">To order</TableHead>
                  <TableHead>Arrives</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id} className={`erp-table-row ${r.is_active ? '' : 'opacity-60'}`}>
                    {canOrder && (
                      <TableCell><Checkbox aria-label={`Select ${r.product_name}`} checked={selected.has(r.id)} onCheckedChange={() => toggle(r.id)} /></TableCell>
                    )}
                    <TableCell>
                      <div className="font-medium">{r.product_name}</div>
                      <div className="text-xs text-muted-foreground">
                        {r.sku ?? ''}{r.trigger_mode === 'auto' ? ' · automatic' : ' · manual'}{r.is_snoozed ? ` · snoozed until ${r.snoozed_until?.slice(0, 10)}` : ''}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs">{r.warehouse_name}{r.location_code ? ` · ${r.location_code}` : ''}</TableCell>
                    <TableCell className="text-xs">{routeLabel(r)}</TableCell>
                    <TableCell className="text-xs">
                      {ruleLabel(r)}
                      {suggestionDiffers(r) && r.suggested && <div className="text-muted-foreground">suggested {r.suggested.min_qty}/{r.suggested.max_qty}</div>}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{qty(r.on_hand)}</TableCell>
                    <TableCell className={`text-right tabular-nums ${r.forecast < r.min_qty ? 'text-destructive' : ''}`} title={`+${qty(r.incoming)} incoming, −${qty(r.outgoing)} outgoing`}>{qty(r.forecast)}</TableCell>
                    <TableCell className="text-right tabular-nums text-xs">{r.daily_usage ? qty(r.daily_usage) : '—'}</TableCell>
                    <TableCell className="text-xs">{coverLabel(r.days_of_cover)}</TableCell>
                    <TableCell className="text-right">
                      {r.qty_to_order > 0 && canOrder ? (
                        <Input className="h-7 w-24 text-right tabular-nums" inputMode="decimal" aria-label={`Quantity to order for ${r.product_name}`}
                          value={quantities[r.id] ?? String(r.qty_to_order)} onChange={(e) => setQuantities((q) => ({ ...q, [r.id]: e.target.value }))} />
                      ) : <span className="tabular-nums">{r.qty_to_order ? qty(r.qty_to_order) : '—'}</span>}
                    </TableCell>
                    <TableCell className="text-xs">{r.arrival_date}</TableCell>
                    <TableCell className="whitespace-nowrap text-right">
                      {canOrder && r.qty_to_order > 0 && (
                        <Button size="sm" variant="outline" disabled={order.isPending} onClick={() => void orderLines([r.id])}>Order</Button>
                      )}
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" aria-label="More"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {canEdit && suggestionDiffers(r) && (
                            <DropdownMenuItem onClick={() => void applySuggestion(r)}><Sparkles className="mr-2 h-4 w-4" /> Use suggested min/max</DropdownMenuItem>
                          )}
                          {canEdit && (r.is_snoozed ? (
                            <DropdownMenuItem onClick={() => void doSnooze(r, 'none')}><BellOff className="mr-2 h-4 w-4" /> End snooze</DropdownMenuItem>
                          ) : (
                            <>
                              <DropdownMenuItem onClick={() => void doSnooze(r, 'day')}><BellOff className="mr-2 h-4 w-4" /> Snooze 1 day</DropdownMenuItem>
                              <DropdownMenuItem onClick={() => void doSnooze(r, 'week')}><BellOff className="mr-2 h-4 w-4" /> Snooze 1 week</DropdownMenuItem>
                              <DropdownMenuItem onClick={() => void doSnooze(r, 'month')}><BellOff className="mr-2 h-4 w-4" /> Snooze 1 month</DropdownMenuItem>
                            </>
                          ))}
                          {canEdit && <DropdownMenuItem onClick={() => setEditing(r)}><Pencil className="mr-2 h-4 w-4" /> Edit</DropdownMenuItem>}
                          {hasPermission('delete_reorder_rules') && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem className="text-destructive" onClick={() => setDeleting(r)}><Trash2 className="mr-2 h-4 w-4" /> Delete</DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
                {!rows.length && (
                  <TableRow>
                    <TableCell colSpan={canOrder ? 12 : 11} className="py-12 text-center text-sm text-muted-foreground">
                      {rules.isLoading ? 'Loading…' : tab === 'to_order' ? 'Nothing needs ordering: every product is at or above its minimum.' : 'No reordering rules yet. Add one to keep a product in stock.'}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          <LoadMore hasNextPage={rules.hasNextPage} isFetchingNextPage={rules.isFetchingNextPage} fetchNextPage={rules.fetchNextPage}
            loaded={rows.length} total={rules.total} noun="rules" />
        </>
      )}
      {editing && <RuleDialog rule={editing === 'new' ? null : editing} prefill={editing === 'new' ? prefill : null} onClose={() => setEditing(null)} />}
      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete the rule for {deleting?.product_name}?</AlertDialogTitle>
            <AlertDialogDescription>It will no longer be reordered in {deleting?.warehouse_name}. Transfers it already made stay.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={() => {
              const r = deleting;
              setDeleting(null);
              if (r) remove.mutateAsync(r.id).then(() => toast.success('Rule deleted')).catch((e) => toast.error(errorMessage(e)));
            }}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function RuleDialog({ rule, prefill, onClose }: { rule: ReorderRule | null; prefill: RuleInput | null; onClose: () => void }) {
  const create = useCreateRule();
  const update = useUpdateRule();
  const warehouses = useInfiniteInventoryWarehouses({});
  const [form, setForm] = useState({
    product_id: rule?.product_id ?? prefill?.product_id ?? '',
    warehouse_id: rule?.warehouse_id ?? prefill?.warehouse_id ?? '',
    min: String(rule?.min_qty ?? prefill?.min_qty ?? ''),
    max: String(rule?.max_qty ?? prefill?.max_qty ?? ''),
    multiple: String(rule?.multiple_qty ?? ''),
    route: (rule?.route ?? 'buy') as RuleRoute,
    source: rule?.source_warehouse_id ?? '',
    vendor: rule?.vendor_name ?? '',
    lead: rule?.lead_days?.toString() ?? '',
    trigger: (rule?.trigger_mode ?? 'auto') as RuleTrigger,
    active: rule?.is_active ?? true,
    notes: rule?.notes ?? '',
  });
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));
  const save = async () => {
    setError(null);
    const input: RuleInput = {
      min_qty: Number(form.min || 0), max_qty: Number(form.max || 0), multiple_qty: Number(form.multiple || 0),
      route: form.route, source_warehouse_id: form.route === 'resupply' ? form.source || null : null,
      vendor_name: (form.route === 'buy' || form.route === 'dropship') ? form.vendor.trim() : '', lead_days: form.lead.trim() === '' ? null : Number(form.lead),
      trigger_mode: form.trigger, is_active: form.active, notes: form.notes.trim(),
    };
    if (input.max_qty! < input.min_qty!) return setError('The maximum cannot be below the minimum');
    if (form.route === 'resupply' && !form.source) return setError('Choose the warehouse to resupply from');
    try {
      if (rule) {
        await update.mutateAsync({ id: rule.id, input });
        toast.success('Rule saved');
      } else {
        if (!form.product_id || !form.warehouse_id) return setError('Choose the product and the warehouse');
        if (input.source_warehouse_id === null) delete input.source_warehouse_id;
        await create.mutateAsync({ ...input, product_id: form.product_id, warehouse_id: form.warehouse_id });
        toast.success('Rule created');
      }
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  const whOptions = warehouses.rows;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{rule ? `Rule for ${rule.product_name}` : 'New reordering rule'}</DialogTitle>
          <DialogDescription>When the forecast falls below the minimum, order enough to reach the maximum.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {!rule && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="rule-product">Product *</Label>
                <EntityPicker type="product" value={form.product_id || null} onChange={(id) => set('product_id', id ?? '')} placeholder="Product…" id="rule-product" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="rule-wh">Warehouse *</Label>
                <Select value={form.warehouse_id || ALL} onValueChange={(v) => set('warehouse_id', v === ALL ? '' : v)}>
                  <SelectTrigger id="rule-wh" className="w-full"><SelectValue placeholder="Warehouse" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>Choose…</SelectItem>
                    {whOptions.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5"><Label htmlFor="rule-min">Minimum</Label><Input id="rule-min" inputMode="decimal" value={form.min} onChange={(e) => set('min', e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="rule-max">Maximum</Label><Input id="rule-max" inputMode="decimal" value={form.max} onChange={(e) => set('max', e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="rule-multiple">Order multiple</Label><Input id="rule-multiple" inputMode="decimal" value={form.multiple} onChange={(e) => set('multiple', e.target.value)} placeholder="Any" /></div>
          </div>
          {rule?.suggested && (
            <p className="text-xs text-muted-foreground">
              From the last 30 days ({qty(rule.daily_usage)} a day, {rule.effective_lead_days} days' lead time): min {rule.suggested.min_qty}, max {rule.suggested.max_qty}.{' '}
              <button type="button" className="text-primary underline" onClick={() => setForm((f) => ({ ...f, min: String(rule.suggested!.min_qty), max: String(rule.suggested!.max_qty) }))}>Use it</button>
            </p>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="rule-route">Route</Label>
              <Select value={form.route} onValueChange={(v) => set('route', v as RuleRoute)}>
                <SelectTrigger id="rule-route" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="buy">Buy (draft receipt)</SelectItem>
                  <SelectItem value="resupply">Resupply from a warehouse</SelectItem>
                  <SelectItem value="make_to_order">Make to Order</SelectItem>
                  <SelectItem value="dropship">Dropship</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {form.route === 'resupply' ? (
              <div className="space-y-1.5">
                <Label htmlFor="rule-source">Resupply from *</Label>
                <Select value={form.source || ALL} onValueChange={(v) => set('source', v === ALL ? '' : v)}>
                  <SelectTrigger id="rule-source" className="w-full"><SelectValue placeholder="Warehouse" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>Choose…</SelectItem>
                    {whOptions.filter((w) => w.id !== (rule?.warehouse_id ?? form.warehouse_id)).map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <div className="space-y-1.5"><Label htmlFor="rule-vendor">Supplier</Label><Input id="rule-vendor" value={form.vendor} maxLength={255} onChange={(e) => set('vendor', e.target.value)} /></div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label htmlFor="rule-lead">Lead time (days)</Label><Input id="rule-lead" inputMode="numeric" value={form.lead} onChange={(e) => set('lead', e.target.value.replace(/[^0-9]/g, ''))} placeholder="The product's" /></div>
            <div className="space-y-1.5">
              <Label htmlFor="rule-trigger">Trigger</Label>
              <Select value={form.trigger} onValueChange={(v) => set('trigger', v as RuleTrigger)}>
                <SelectTrigger id="rule-trigger" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">Automatic: order when stock goes out</SelectItem>
                  <SelectItem value="manual">Manual: wait for Order</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5"><Label htmlFor="rule-notes">Notes</Label><Textarea id="rule-notes" rows={2} value={form.notes} maxLength={2000} onChange={(e) => set('notes', e.target.value)} /></div>
          <div className="flex items-center gap-2"><Switch id="rule-active" checked={form.active} onCheckedChange={(v: boolean) => set('active', v)} /><Label htmlFor="rule-active">Active</Label></div>
          {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={create.isPending || update.isPending} onClick={() => void save()}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
