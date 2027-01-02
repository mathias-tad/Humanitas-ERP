import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Loader2, Lock, LockOpen, Play, Save, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { DateInput } from '@/components/ui/date-input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import {
  DEFAULT_ACCOUNT_LABELS,
  accountingSourceLink,
  useAccountingAccounts,
  useAccountingSettings,
  useAccountingSyncStatus,
  useRunAccountingSync,
  useSetupAccounting,
  useUpdateAccountingDefaults,
  useUpdateAccountingSettings,
  type SyncRunResult,
} from '@/hooks/useAccounting';
import { InventoryValuationCard } from './InventoryValuationCard';

const todayIso = () => new Date().toISOString().slice(0, 10);

const MONTHS = [
  [1, 'January'], [2, 'February'], [3, 'March'], [4, 'April'], [5, 'May'], [6, 'June'],
  [7, 'July'], [8, 'August'], [9, 'September'], [10, 'October'], [11, 'November'], [12, 'December'],
] as const;

/**
 * Accounting Settings (/accounting/settings): initial Ethiopian chart setup, start & lock dates,
 * fiscal year end, auto-post toggle, default accounts table, and the Invoicing -> Accounting sync card.
 */
export default function AccountingSettingsPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('manage_accounting_settings');
  const canSync = hasPermission('run_accounting_sync');

  const settings = useAccountingSettings();
  const setup = useSetupAccounting();
  const updateSettings = useUpdateAccountingSettings();
  const updateDefaults = useUpdateAccountingDefaults();
  const accounts = useAccountingAccounts({ active: 'active' });
  const syncStatus = useAccountingSyncStatus(!!settings.data?.configured);
  const runSync = useRunAccountingSync();

  const [setupStartDate, setSetupStartDate] = useState(todayIso);
  const [startDate, setStartDate] = useState('');
  const [lockDate, setLockDate] = useState('');
  const [fyMonth, setFyMonth] = useState('7');
  const [fyDay, setFyDay] = useState('7');
  const [autoPost, setAutoPost] = useState(true);
  const [posDailySummary, setPosDailySummary] = useState(true);
  const [defaultsMap, setDefaultsMap] = useState<Record<string, string>>({});
  const [lastSync, setLastSync] = useState<SyncRunResult | null>(null);

  useEffect(() => {
    const s = settings.data;
    if (!s?.configured) return;
    setStartDate(s.start_date ? String(s.start_date).slice(0, 10) : todayIso());
    setLockDate(s.lock_date ? String(s.lock_date).slice(0, 10) : '');
    setFyMonth(String(s.fiscal_year_end_month ?? 7));
    setFyDay(String(s.fiscal_year_end_day ?? 7));
    setAutoPost(!!s.auto_post);
    setPosDailySummary(s.pos_daily_summary !== false);
    const map: Record<string, string> = {};
    for (const d of s.defaults ?? []) map[d.key] = d.account_id;
    setDefaultsMap(map);
  }, [settings.data]);

  if (settings.isLoading) {
    return <div className="flex justify-center p-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  }
  if (settings.isError) {
    return <div className="p-6 text-sm text-destructive">{errorMessage(settings.error)}</div>;
  }

  const s = settings.data;

  if (!s?.configured) {
    return (
      <div className="max-w-2xl space-y-4 p-6">
        <PageHeader
          title="Accounting Setup"
          description="Install the Ethiopian chart of accounts (42 IFRS accounts), journals, and default accounts."
        />
        <div className="space-y-4 rounded-lg border p-6">
          <div className="space-y-1.5">
            <Label htmlFor="acc-setup-start">Start date</Label>
            <DateInput id="acc-setup-start" value={setupStartDate} onChange={(e) => setSetupStartDate(e.target.value)} disabled={!canManage} />
            <p className="text-xs text-muted-foreground">
              Documents posted on or after this date are recorded in the general ledger. Earlier documents stay out of the ledger.
            </p>
          </div>
          {canManage ? (
            <Button
              disabled={setup.isPending}
              onClick={() =>
                setup
                  .mutateAsync({ start_date: setupStartDate || todayIso() })
                  .then(() => toast.success('Accounting is set up'))
                  .catch((e) => toast.error(errorMessage(e)))
              }
            >
              {setup.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Set up Accounting
            </Button>
          ) : (
            <p className="text-xs text-muted-foreground">You need the manage_accounting_settings permission to set up Accounting.</p>
          )}
        </div>
      </div>
    );
  }

  const activeAccounts = accounts.data?.data ?? [];
  const defaultKeys = s.defaults ?? [];
  const pendingEntries = Object.entries(syncStatus.data?.pending ?? {});
  const sourceLabels = Object.fromEntries((syncStatus.data?.sources ?? []).map((x) => [x.model, x.label]));

  const saveGeneral = () => {
    updateSettings
      .mutateAsync({
        start_date: startDate || undefined,
        lock_date: lockDate ? lockDate : null,
        fiscal_year_end_month: Number(fyMonth),
        fiscal_year_end_day: Number(fyDay),
        auto_post: autoPost,
        pos_daily_summary: posDailySummary,
      })
      .then(() => toast.success('Accounting settings saved'))
      .catch((e) => toast.error(errorMessage(e)));
  };

  const unlockPeriod = () => {
    updateSettings
      .mutateAsync({ lock_date: null })
      .then(() => {
        setLockDate('');
        toast.success('Period unlocked');
      })
      .catch((e) => toast.error(errorMessage(e)));
  };

  const saveDefaults = () => {
    updateDefaults
      .mutateAsync({ defaults: defaultsMap })
      .then(() => toast.success('Default accounts saved'))
      .catch((e) => toast.error(errorMessage(e)));
  };

  const triggerSync = () => {
    runSync
      .mutateAsync()
      .then((res) => {
        setLastSync(res);
        if (res.problems.length) {
          toast.warning(`Posted ${res.posted}, reversed ${res.reversed}; ${res.problems.length} document(s) had problems`);
        } else {
          toast.success(`Synced: ${res.posted} posted, ${res.reversed} reversed`);
        }
      })
      .catch((e) => toast.error(errorMessage(e)));
  };

  return (
    <div className="max-w-5xl space-y-6 p-6">
      <PageHeader
        title="Accounting Settings"
        description="Configure fiscal year, period locks, default accounts, and automatic posting from Invoicing."
      />

      <div className="grid gap-4 rounded-lg border p-5 md:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="acc-start">Start date</Label>
          <DateInput id="acc-start" value={startDate} disabled={!canManage} onChange={(e) => setStartDate(e.target.value)} />
          <p className="text-xs text-muted-foreground">Invoices and bills dated before this date are not posted automatically.</p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="acc-lock" className="flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5" /> Lock date
          </Label>
          <div className="flex gap-2">
            <DateInput id="acc-lock" value={lockDate} disabled={!canManage} onChange={(e) => setLockDate(e.target.value)} />
            {canManage && s.lock_date && (
              <Button variant="outline" size="sm" onClick={unlockPeriod} disabled={updateSettings.isPending}>
                <LockOpen className="mr-1 h-3.5 w-3.5" /> Unlock
              </Button>
            )}
          </div>
          <p className="text-xs text-warning-foreground">
            Locking is for closed periods: nothing can be posted on or before this date.
          </p>
        </div>

        <div className="space-y-1.5">
          <Label>Fiscal year end month</Label>
          <Select value={fyMonth} onValueChange={setFyMonth} disabled={!canManage}>
            <SelectTrigger aria-label="Fiscal year end month"><SelectValue /></SelectTrigger>
            <SelectContent>
              {MONTHS.map(([m, label]) => <SelectItem key={m} value={String(m)}>{label}</SelectItem>)}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">Ethiopia default: July 7 (Sene 30).</p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="acc-fy-day">Fiscal year end day</Label>
          <Input id="acc-fy-day" type="number" min={1} max={31} value={fyDay} disabled={!canManage} onChange={(e) => setFyDay(e.target.value)} />
        </div>

        <div className="flex items-center justify-between gap-3 rounded-md border p-3 md:col-span-2">
          <div>
            <Label htmlFor="acc-autopost">Auto-post Invoicing documents</Label>
            <p className="text-xs text-muted-foreground">
              Automatically post customer invoices, credit notes, vendor bills, and payments into the ledger.
            </p>
          </div>
          <Switch id="acc-autopost" checked={autoPost} disabled={!canManage} onCheckedChange={setAutoPost} />
        </div>

        <div className="flex items-center justify-between gap-3 rounded-md border p-3 md:col-span-2">
          <div>
            <Label htmlFor="acc-pos-daily">POS daily Z-report summary</Label>
            <p className="text-xs text-muted-foreground">
              Aggregate all POS orders into one journal entry per day instead of individual entries.
            </p>
          </div>
          <Switch id="acc-pos-daily" checked={posDailySummary} disabled={!canManage} onCheckedChange={setPosDailySummary} />
        </div>

        {canManage && (
          <div className="md:col-span-2">
            <Button onClick={saveGeneral} disabled={updateSettings.isPending}>
              {updateSettings.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />} Save settings
            </Button>
          </div>
        )}
      </div>

      <div className="space-y-3 rounded-lg border p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold">Invoicing documents</h2>
            <p className="text-xs text-muted-foreground">Posted or changed Invoicing documents waiting for journal entries.</p>
          </div>
          {canSync && (
            <Button onClick={triggerSync} disabled={runSync.isPending}>
              {runSync.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Play className="mr-2 h-4 w-4" />} Post now
            </Button>
          )}
        </div>

        {syncStatus.isLoading ? (
          <p className="text-xs text-muted-foreground">Checking waiting documents...</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {pendingEntries.map(([model, counts]) => (
              <div key={model} className="rounded-md border p-3 text-sm">
                <p className="text-xs text-muted-foreground">{sourceLabels[model] ?? model}</p>
                <p className="mt-1 font-semibold tabular-nums">
                  {counts.to_post} to post · {counts.to_reverse} to reverse
                </p>
              </div>
            ))}
          </div>
        )}

        {lastSync && (
          <div className="space-y-2 rounded-md border bg-muted/30 p-3 text-sm">
            <p className="flex items-center gap-1.5 font-medium">
              <CheckCircle2 className="h-4 w-4 text-success-foreground" />
              Last run: {lastSync.posted} posted, {lastSync.reversed} reversed
            </p>
            {lastSync.problems.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-destructive">
                  <ShieldAlert className="h-4 w-4" /> {lastSync.problems.length} document(s) could not be posted:
                </p>
                <ul className="space-y-1 text-xs">
                  {lastSync.problems.map((p) => {
                    const link = accountingSourceLink(p.model, p.id);
                    return (
                      <li key={`${p.model}-${p.id}`} className="flex flex-wrap items-center gap-2 rounded border border-destructive/20 bg-destructive/5 px-2.5 py-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-destructive" />
                        {link ? (
                          <Link className="font-medium text-primary hover:underline" to={link}>
                            {p.name ?? p.id}
                          </Link>
                        ) : (
                          <span className="font-medium">{p.name ?? p.id}</span>
                        )}
                        <span className="text-muted-foreground">— {p.problem}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>

      <InventoryValuationCard settings={s} accounts={activeAccounts} />

      <div className="space-y-3 rounded-lg border p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold">Default accounts</h2>
            <p className="text-xs text-muted-foreground">Used when posting invoices, bills, taxes, and payments automatically.</p>
          </div>
          {canManage && (
            <Button variant="outline" onClick={saveDefaults} disabled={updateDefaults.isPending}>
              {updateDefaults.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />} Save defaults
            </Button>
          )}
        </div>
        <div className="rounded-md border">
          <Table>
            <TableHeader className="erp-table-header">
              <TableRow>
                <TableHead>Role</TableHead>
                <TableHead>Account</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {defaultKeys.map((d) => (
                <TableRow key={d.key} className="erp-table-row">
                  <TableCell className="font-medium">
                    {DEFAULT_ACCOUNT_LABELS[d.key] ?? d.key}
                    <span className="block text-xs text-muted-foreground">{d.key}</span>
                  </TableCell>
                  <TableCell>
                    <Select
                      value={defaultsMap[d.key] ?? d.account_id}
                      onValueChange={(v) => setDefaultsMap((m) => ({ ...m, [d.key]: v }))}
                      disabled={!canManage}
                    >
                      <SelectTrigger aria-label={`Default account for ${d.key}`} className="max-w-md">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {activeAccounts.map((a) => (
                          <SelectItem key={a.id} value={a.id}>
                            {a.code} · {a.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  );
}
