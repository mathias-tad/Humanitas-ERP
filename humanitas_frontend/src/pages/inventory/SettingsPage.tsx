import { useEffect, useState } from 'react';
import { Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import {
  approvalValue, sampleNumber, useInventorySettings, useNumbering, useRenameStagingLocation, useStagingLocations,
  useUpdateInventorySettings, useUpdateNumbering,
  type CostingMethod, type InventorySettings, type NumberingRow, type RemovalStrategy, type StagingLocationRow,
} from '@/hooks/useInventoryOverview';

const COSTING: Record<CostingMethod, string> = { fifo: 'FIFO (first in, first out)', avco: 'AVCO (average cost)', standard: 'Standard cost' };
const REMOVAL: Record<RemovalStrategy, string> = { fefo: 'First expiry, first out (FEFO)', fifo: 'First in, first out (FIFO)', lifo: 'Last in, first out (LIFO)' };

/**
 * Inventory settings of the company in the switcher (featureslist §2; Odoo Inventory -> Configuration
 * -> Settings and Operation Types): costing, picking, expiry and alerts, and document numbering.
 */
export default function SettingsPage() {
  const { hasPermission } = useAuth();
  const canEdit = hasPermission('edit_inventory_settings');
  const settings = useInventorySettings();
  const numbering = useNumbering();
  const staging = useStagingLocations();
  const save = useUpdateInventorySettings();
  const [form, setForm] = useState<InventorySettings | null>(null);
  const [editing, setEditing] = useState<NumberingRow | null>(null);
  const [renaming, setRenaming] = useState<StagingLocationRow | null>(null);
  useEffect(() => { if (settings.data) setForm(settings.data); }, [settings.data]);

  const submit = async () => {
    if (!form) return;
    try {
      await save.mutateAsync({
        default_costing_method: form.default_costing_method,
        default_removal_strategy: form.default_removal_strategy === 'closest' ? 'fefo' : form.default_removal_strategy,
        allow_negative_stock: form.allow_negative_stock, expiry_warn_days: Number(form.expiry_warn_days) || 0, low_stock_alert: form.low_stock_alert,
        transit_between_warehouses: form.transit_between_warehouses ?? true, transit_alert_days: Number(form.transit_alert_days ?? 7) || 0,
        // Empty or 0 = one approval is enough.
        count_approval_value: approvalValue(form.count_approval_value),
        dispatch_scan_required: form.dispatch_scan_required ?? false,
      });
      toast.success('Settings saved');
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  const set = <K extends keyof InventorySettings>(k: K, v: InventorySettings[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));

  return (
    <div className="space-y-5 p-6">
      <PageHeader title="Inventory Settings" description="How this company values, picks and numbers its stock." />
      <ActiveScopeBanner />
      {settings.isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
      {settings.isError && <p className="text-sm text-destructive">{errorMessage(settings.error)}</p>}
      {form && (
        <fieldset disabled={!canEdit || save.isPending} className="grid gap-4 lg:grid-cols-2">
          <section className="space-y-3 rounded-lg border p-4">
            <h2 className="text-sm font-semibold">Valuation</h2>
            <div className="space-y-1.5">
              <Label htmlFor="set-costing">Costing method for new products</Label>
              <Select value={form.default_costing_method} onValueChange={(v) => set('default_costing_method', v as CostingMethod)}>
                <SelectTrigger id="set-costing" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{(Object.keys(COSTING) as CostingMethod[]).map((k) => <SelectItem key={k} value={k}>{COSTING[k]}</SelectItem>)}</SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">Products already in stock keep their method.</p>
            </div>
          </section>
          <section className="space-y-3 rounded-lg border p-4">
            <h2 className="text-sm font-semibold">Picking</h2>
            <div className="space-y-1.5">
              <Label htmlFor="set-removal">Removal strategy</Label>
              <Select value={form.default_removal_strategy === 'closest' ? 'fefo' : form.default_removal_strategy} onValueChange={(v) => set('default_removal_strategy', v as RemovalStrategy)}>
                <SelectTrigger id="set-removal" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{(Object.keys(REMOVAL) as RemovalStrategy[]).map((k) => <SelectItem key={k} value={k}>{REMOVAL[k]}</SelectItem>)}</SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">Which lots and bins Assign lots picks first, when a location sets none.</p>
            </div>
            <div className="flex items-start gap-2">
              <Switch id="set-negative" checked={form.allow_negative_stock} onCheckedChange={(v: boolean) => set('allow_negative_stock', v)} />
              <div>
                <Label htmlFor="set-negative">Allow negative stock</Label>
                <p className="text-xs text-muted-foreground">Deliveries and adjustments may take more than is recorded; fix it later with a stocktake.</p>
              </div>
            </div>
          </section>
          <section className="space-y-3 rounded-lg border p-4">
            <h2 className="text-sm font-semibold">Expiry and alerts</h2>
            <div className="space-y-1.5">
              <Label htmlFor="set-expiry">Alert days before expiry (new products)</Label>
              <Input id="set-expiry" inputMode="numeric" className="w-32" value={String(form.expiry_warn_days)} onChange={(e) => set('expiry_warn_days', Number(e.target.value.replace(/[^0-9]/g, '') || 0))} />
            </div>
            <div className="flex items-start gap-2">
              <Switch id="set-alerts" checked={form.low_stock_alert} onCheckedChange={(v: boolean) => set('low_stock_alert', v)} />
              <div>
                <Label htmlFor="set-alerts">Low-stock and expiry alerts</Label>
                <p className="text-xs text-muted-foreground">Show what is below its minimum and what expires soon on the overview.</p>
              </div>
            </div>
          </section>
          <section className="space-y-3 rounded-lg border p-4">
            <h2 className="text-sm font-semibold">Transfers between warehouses</h2>
            <div className="flex items-start gap-2">
              <Switch id="set-transit" checked={form.transit_between_warehouses ?? true} onCheckedChange={(v: boolean) => set('transit_between_warehouses', v)} />
              <div>
                <Label htmlFor="set-transit">Go through transit</Label>
                <p className="text-xs text-muted-foreground">Mark done ships the goods into the source warehouse's Transit location; the other warehouse receives them with a second transfer. Off: the stock moves in one step.</p>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="set-transit-days">Flag goods in transit after (days)</Label>
              <Input id="set-transit-days" inputMode="numeric" className="w-32" value={String(form.transit_alert_days ?? 7)} onChange={(e) => set('transit_alert_days', Number(e.target.value.replace(/[^0-9]/g, '') || 0))} />
              <p className="text-xs text-muted-foreground">0 never flags them.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="set-count-approval">Second stocktake approval from (value)</Label>
              <Input id="set-count-approval" inputMode="decimal" className="w-40" placeholder="No second approval"
                value={form.count_approval_value == null ? '' : String(form.count_approval_value)}
                onChange={(e) => set('count_approval_value', e.target.value.replace(/[^0-9.]/g, '') || null)} />
              <p className="text-xs text-muted-foreground">
                When the gains and losses of a stocktake together are worth at least this, a second, different person must approve it before it changes stock. Leave empty for one approval.
              </p>
            </div>
            <div className="flex items-start gap-2">
              <Switch id="set-dispatch-scan" checked={form.dispatch_scan_required ?? false} onCheckedChange={(v: boolean) => set('dispatch_scan_required', v)} />
              <div>
                <Label htmlFor="set-dispatch-scan">Scan every item before deliveries leave</Label>
                <p className="text-xs text-muted-foreground">A delivery (its Pack step, or the delivery itself when the warehouse does not pack) can be marked done only after every line was scanned in full on the phone.</p>
              </div>
            </div>
          </section>
          <section className="flex flex-col justify-between gap-3 rounded-lg border p-4">
            <div className="text-sm">
              <div className="font-semibold">This company</div>
              <p className="text-xs text-muted-foreground">
                {form.warehouses} active warehouse{form.warehouses === 1 ? '' : 's'}. {form.own ? 'It has its own settings.' : 'It uses the shared settings until it saves its own.'}
              </p>
            </div>
            {canEdit && <Button className="self-end" onClick={() => void submit()} disabled={save.isPending}>Save</Button>}
          </section>
        </fieldset>
      )}

      <section aria-label="Numbering" className="rounded-lg border">
        <div className="border-b px-4 py-2">
          <h2 className="text-sm font-semibold">Numbering</h2>
          <p className="text-xs text-muted-foreground">The prefix and next number of each document this company makes.</p>
        </div>
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Document</TableHead>
              <TableHead>Prefix</TableHead>
              <TableHead className="text-right">Next number</TableHead>
              <TableHead>Next one</TableHead>
              <TableHead className="text-right">Open</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {(numbering.data?.data ?? []).map((n) => (
              <TableRow key={n.kind} className="erp-table-row">
                <TableCell>{n.label}{n.own ? null : <Badge variant="outline" className="ml-2">shared</Badge>}</TableCell>
                <TableCell className="font-mono text-xs">{n.prefix || '—'}</TableCell>
                <TableCell className="text-right tabular-nums">{n.next_number}</TableCell>
                <TableCell className="font-mono text-xs">{n.sample}</TableCell>
                <TableCell className="text-right tabular-nums">{n.open ?? '—'}</TableCell>
                <TableCell className="text-right">
                  {canEdit && <Button size="sm" variant="ghost" onClick={() => setEditing(n)}><Pencil className="mr-1 h-3.5 w-3.5" /> Edit</Button>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>
      <section aria-label="Staging locations" className="rounded-lg border">
        <div className="border-b px-4 py-2">
          <h2 className="text-sm font-semibold">Damaged / Quarantine staging locations</h2>
          <p className="text-xs text-muted-foreground">Receipts and returns can land here without being picked or counted for replenishment. Rename per warehouse if needed.</p>
        </div>
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Warehouse</TableHead>
              <TableHead>Code</TableHead>
              <TableHead>Name</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {(staging.data?.data ?? []).map((row) => (
              <TableRow key={row.warehouse_id} className="erp-table-row">
                <TableCell>{row.warehouse_name}</TableCell>
                <TableCell className="font-mono text-xs">{row.code}</TableCell>
                <TableCell>{row.name}</TableCell>
                <TableCell className="text-right">
                  {canEdit && (
                    <Button size="sm" variant="ghost" onClick={() => setRenaming(row)}>
                      <Pencil className="mr-1 h-3.5 w-3.5" /> Rename
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>
      {editing && <NumberingDialog row={editing} onClose={() => setEditing(null)} />}
      {renaming && <StagingRenameDialog row={renaming} onClose={() => setRenaming(null)} />}
    </div>
  );
}

function StagingRenameDialog({ row, onClose }: { row: StagingLocationRow; onClose: () => void }) {
  const rename = useRenameStagingLocation();
  const [name, setName] = useState(row.name);
  const valid = name.trim().length > 0 && name.trim().length <= 120;
  const go = async () => {
    try {
      await rename.mutateAsync({ warehouseId: row.warehouse_id, name: name.trim() });
      toast.success(`Staging location renamed to "${name.trim()}"`);
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Rename staging location ({row.warehouse_name})</DialogTitle>
          <DialogDescription>Code {row.code} stays the same; only the display name changes.</DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="staging-name">Name</Label>
          <Input id="staging-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={!valid || rename.isPending} onClick={() => void go()}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function NumberingDialog({ row, onClose }: { row: NumberingRow; onClose: () => void }) {
  const update = useUpdateNumbering();
  const [prefix, setPrefix] = useState(row.prefix);
  const [next, setNext] = useState(String(row.next_number));
  const valid = /^[A-Za-z0-9/_-]{0,8}$/.test(prefix) && Number(next) >= 1;
  const go = async () => {
    try {
      await update.mutateAsync({ kind: row.kind, prefix, next_number: Number(next) });
      toast.success(`${row.label}: next is ${sampleNumber(prefix, Number(next))}`);
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{row.label}</DialogTitle>
          <DialogDescription>Up to 8 letters, digits, / - or _. A number already used cannot be handed out again.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5"><Label htmlFor="num-prefix">Prefix</Label><Input id="num-prefix" className="font-mono" value={prefix} maxLength={8} onChange={(e) => setPrefix(e.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="num-next">Next number</Label><Input id="num-next" inputMode="numeric" value={next} onChange={(e) => setNext(e.target.value.replace(/[^0-9]/g, ''))} /></div>
        </div>
        <p className="text-sm">Next one: <span className="font-mono">{valid ? sampleNumber(prefix, Number(next)) : '—'}</span></p>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={!valid || update.isPending} onClick={() => void go()}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
