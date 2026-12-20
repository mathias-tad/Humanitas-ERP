import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Loader2, PackageCheck, Play, Save, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { DateInput } from '@/components/ui/date-input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import {
  formatEtb,
  usePostOpeningStock,
  useRunStockSync,
  useStockAccountingStatus,
  useUpdateAccountingSettings,
  type AccountRow,
  type AccountingSettings,
  type StockSyncRunResult,
} from '@/hooks/useAccounting';

const todayIso = () => new Date().toISOString().slice(0, 10);

/**
 * Inventory valuation in the ledger (stock_account bridge): manual or perpetual from a start date,
 * what waits, the opening stock entry and the check of the Inventory account against the stock value.
 */
export function InventoryValuationCard({ settings, accounts }: { settings: AccountingSettings; accounts: AccountRow[] }) {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('manage_accounting_settings');
  const canSync = hasPermission('run_accounting_sync');
  const status = useStockAccountingStatus(settings.configured);
  const update = useUpdateAccountingSettings();
  const runSync = useRunStockSync();
  const postOpening = usePostOpeningStock();

  const [mode, setMode] = useState<'manual' | 'perpetual'>(settings.inventory_valuation ?? 'manual');
  const [start, setStart] = useState(settings.inventory_valuation_start ?? '');
  const [counterpart, setCounterpart] = useState('');
  const [lastRun, setLastRun] = useState<StockSyncRunResult | null>(null);

  useEffect(() => {
    setMode(settings.inventory_valuation ?? 'manual');
    setStart(settings.inventory_valuation_start ?? '');
  }, [settings.inventory_valuation, settings.inventory_valuation_start]);

  const st = status.data;
  // The start date is fixed once stock has been posted (the server refuses a change).
  const posted = !!st?.start_locked;
  const changed = mode !== (settings.inventory_valuation ?? 'manual') || (mode === 'perpetual' && start !== (settings.inventory_valuation_start ?? ''));

  const save = async () => {
    try {
      await update.mutateAsync({
        inventory_valuation: mode,
        ...(mode === 'perpetual' ? { inventory_valuation_start: start || todayIso() } : {}),
      });
      toast.success(mode === 'perpetual' ? 'Perpetual inventory valuation is on' : 'Inventory valuation set to manual');
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const run = async () => {
    try {
      const r = await runSync.mutateAsync();
      setLastRun(r);
      toast.success(`${r.posted} stock entr${r.posted === 1 ? 'y' : 'ies'} posted`);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const opening = async () => {
    try {
      const r = await postOpening.mutateAsync(counterpart ? { counterpart_account_id: counterpart } : {});
      toast.success(r.posted ? `Opening stock of ${formatEtb(r.value)} posted` : 'The opening stock entry is already up to date');
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const labels = Object.fromEntries((st?.sources ?? []).map((s) => [s.model, s.label]));
  const perpetual = settings.inventory_valuation === 'perpetual';

  return (
    <div className="space-y-4 rounded-lg border p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-1.5 text-base font-semibold"><PackageCheck className="h-4 w-4" /> Inventory valuation</h2>
          <p className="text-xs text-muted-foreground">
            Manual: stock is not posted and vendor bills go to expenses. Perpetual: every valued stock move posts to Inventory at its cost,
            and bills of storable products clear Goods received not yet billed.
          </p>
        </div>
        {perpetual && canSync && (
          <Button onClick={run} disabled={runSync.isPending}>
            {runSync.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Play className="mr-2 h-4 w-4" />} Post now
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-end gap-4">
        <div className="space-y-1.5">
          <Label>Valuation</Label>
          <Select value={mode} onValueChange={(v) => setMode(v as 'manual' | 'perpetual')} disabled={!canManage}>
            <SelectTrigger aria-label="Inventory valuation" className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="manual">Manual</SelectItem>
              <SelectItem value="perpetual">Perpetual</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {mode === 'perpetual' && (
          <div className="space-y-1.5">
            <Label htmlFor="inv-val-start">Start date</Label>
            <DateInput
              id="inv-val-start"
              value={start}
              onChange={(e) => setStart(e.target.value)}
              disabled={!canManage || (perpetual && posted)}
              title={perpetual && posted ? 'Fixed: stock has been posted from this date' : undefined}
              className="w-40"
            />
          </div>
        )}
        {canManage && changed && (
          <Button onClick={save} disabled={update.isPending}>
            {update.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />} Save
          </Button>
        )}
      </div>

      {perpetual && st?.configured && (
        <>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {Object.entries(st.pending ?? {}).map(([model, c]) => (
              <div key={model} className="rounded-md border p-3 text-sm">
                <p className="text-xs text-muted-foreground">{labels[model] ?? model}</p>
                <p className="mt-1 font-semibold tabular-nums">{c.to_post} to post · {c.to_reverse} to reverse</p>
              </div>
            ))}
            <div className="rounded-md border p-3 text-sm">
              <p className="text-xs text-muted-foreground">Waiting for the valuation engine</p>
              <p className="mt-1 font-semibold tabular-nums">{st.waiting_valuation ?? 0} move(s)</p>
            </div>
          </div>

          {st.check && (
            <div
              role={st.check.matches ? undefined : 'alert'}
              className={`flex flex-wrap items-center gap-2 rounded-md border px-3 py-2 text-sm ${st.check.matches ? 'border-success bg-success-surface text-success-foreground' : 'border-warning bg-warning-surface text-warning-foreground'}`}
            >
              {st.check.matches ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
              <span>
                Inventory account {formatEtb(st.check.ledger)} · stock value {formatEtb(st.check.stock)}
                {!st.check.matches && ` · difference ${formatEtb(st.check.difference)} (post the opening stock and waiting moves, or check the moves before the start date)`}
              </span>
            </div>
          )}

          {st.opening && (
            <div className="flex flex-wrap items-end gap-3 rounded-md border p-3 text-sm">
              <div className="min-w-56 flex-1">
                <p className="font-medium">Opening stock on {st.opening.start}: {formatEtb(st.opening.value)}</p>
                <p className="text-xs text-muted-foreground">
                  {st.opening.entry_id
                    ? <>Posted as <Link className="text-primary hover:underline" to={`/accounting/entries/${st.opening.entry_id}`}>{st.opening.entry_name ?? 'entry'}</Link>{st.opening.up_to_date ? '' : ' — out of date; post it again'}</>
                    : 'Not posted yet. It is credited to Suspense unless you pick another account.'}
                </p>
              </div>
              {canManage && !st.opening.up_to_date && (
                <>
                  <Select value={counterpart || 'suspense'} onValueChange={(v) => setCounterpart(v === 'suspense' ? '' : v)}>
                    <SelectTrigger aria-label="Opening stock counterpart account" className="w-64"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="suspense">Suspense (default)</SelectItem>
                      {accounts.filter((a) => a.account_type.startsWith('equity') || a.account_type.startsWith('liability')).map((a) => (
                        <SelectItem key={a.id} value={a.id}>{a.code} · {a.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button variant="outline" onClick={opening} disabled={postOpening.isPending}>
                    {postOpening.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />} Post opening stock
                  </Button>
                </>
              )}
            </div>
          )}

          {lastRun && lastRun.problems.length > 0 && (
            <div className="space-y-1.5 rounded-md border border-destructive/20 bg-destructive/5 p-3 text-xs">
              <p className="flex items-center gap-1.5 font-semibold text-destructive">
                <ShieldAlert className="h-4 w-4" /> {lastRun.problems.length} stock entr(ies) could not be posted:
              </p>
              <ul className="space-y-1">
                {lastRun.problems.map((p) => <li key={`${p.model}-${p.id}`}>{p.name ?? p.id} — {p.problem}</li>)}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}
