import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, Download, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { DateInput } from '@/components/ui/date-input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import {
  accountingSourceLink,
  defaultReportRange,
  downloadGeneralLedgerCsv,
  downloadTrialBalanceCsv,
  formatEtb,
  validateReportRange,
  useAccountingAccounts,
  useAccountingSettings,
  useEbitdaReport,
  useCashFlowReport,
  useConsolidatedReport,
  useIntercompanyEliminations,
  useGeneralLedger,
  usePartnerBalances,
  useTrialBalance,
} from '@/hooks/useAccounting';
import { BalanceSheetReportView, ProfitLossReportView } from './FinancialStatements';

type ReportTab = 'pl' | 'bs' | 'tb' | 'gl' | 'partners' | 'ebitda' | 'cashflow' | 'consolidated' | 'eliminations';
const TABS: ReportTab[] = ['pl', 'bs', 'tb', 'gl', 'partners', 'ebitda', 'cashflow', 'consolidated', 'eliminations'];

const todayIso = () => new Date().toISOString().slice(0, 10);

function presetRange(preset: 'month' | 'quarter' | 'year', ref = todayIso()): { from: string; to: string } {
  const y = Number(ref.slice(0, 4));
  const m = Number(ref.slice(5, 7));
  if (preset === 'month') return { from: `${ref.slice(0, 7)}-01`, to: ref };
  if (preset === 'quarter') {
    const qStart = Math.floor((m - 1) / 3) * 3 + 1;
    return { from: `${y}-${String(qStart).padStart(2, '0')}-01`, to: ref };
  }
  return defaultReportRange(ref);
}

/**
 * Accounting Reports (/accounting/reports): Trial Balance, General Ledger, and Partner Balances.
 */
export default function AccountingReportsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { hasPermission } = useAuth();
  const canExport = hasPermission('export_accounting_reports');

  const initialTab = (searchParams.get('tab') as ReportTab) || 'tb';
  const [tab, setTab] = useState<ReportTab>(TABS.includes(initialTab) ? initialTab : 'tb');
  const [range, setRange] = useState(() => defaultReportRange());
  const [hideZero, setHideZero] = useState(true);

  const [accountId, setAccountId] = useState(() => searchParams.get('accountId') ?? '');
  const [partnerFilter, setPartnerFilter] = useState(() => searchParams.get('partnerId') ?? '');
  const [glPage, setGlPage] = useState(1);

  const [partnerKind, setPartnerKind] = useState<'receivable' | 'payable'>('receivable');
  const [asOf, setAsOf] = useState(todayIso);

  const accounts = useAccountingAccounts({ active: 'all' });
  const settings = useAccountingSettings();

  useEffect(() => {
    const t = searchParams.get('tab') as ReportTab | null;
    const aid = searchParams.get('accountId');
    const pid = searchParams.get('partnerId');
    if (t && TABS.includes(t)) setTab(t);
    if (aid) setAccountId(aid);
    if (pid !== null) setPartnerFilter(pid);
  }, [searchParams]);

  useEffect(() => {
    if (!accountId && accounts.data?.data?.length) {
      setAccountId(accounts.data.data[0].id);
    }
  }, [accountId, accounts.data]);

  const rangeErr = validateReportRange(range.from, range.to);
  const tb = useTrialBalance({ from: range.from, to: range.to, hide_zero: hideZero }, tab === 'tb');
  const gl = useGeneralLedger(
    accountId || undefined,
    { from: range.from, to: range.to, partner_id: partnerFilter || undefined, page: glPage, limit: 100 },
    tab === 'gl',
  );
  const partners = usePartnerBalances({ kind: partnerKind, as_of: asOf }, tab === 'partners');
  const ebitda = useEbitdaReport({ date_from: range.from, date_to: range.to }, tab === 'ebitda');
  const cashflow = useCashFlowReport({ date_from: range.from, date_to: range.to }, tab === 'cashflow');
  const consolidated = useConsolidatedReport({ date_to: asOf }, tab === 'consolidated');
  const eliminations = useIntercompanyEliminations({ date_from: range.from, date_to: range.to }, tab === 'eliminations');

  const openGl = (aid: string, pid?: string | null) => {
    setAccountId(aid);
    setPartnerFilter(pid ?? '');
    setGlPage(1);
    setTab('gl');
    const next = new URLSearchParams();
    next.set('tab', 'gl');
    next.set('accountId', aid);
    if (pid) next.set('partnerId', pid);
    setSearchParams(next, { replace: true });
  };

  /** From a statement line to its general ledger over the statement's dates. */
  const drillToGl = (aid: string, r: { from: string; to: string }) => {
    setRange(r);
    openGl(aid);
  };

  const openPartnerGl = (pid: string | null) => {
    const key = partnerKind === 'payable' ? 'payable' : 'receivable';
    const defId = settings.data?.defaults?.find((d) => d.key === key)?.account_id
      ?? accounts.data?.data?.find((a) => a.account_type === (partnerKind === 'payable' ? 'liability_payable' : 'asset_receivable'))?.id;
    if (!defId) {
      toast.error(`No ${key} account found`);
      return;
    }
    openGl(defId, pid);
  };

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="Accounting Reports"
        description="Profit and loss, balance sheet, trial balance, general ledger with running balance, and customer / vendor balances."
      />

      <Tabs value={tab} onValueChange={(v) => setTab(v as ReportTab)}>
        <TabsList>
          <TabsTrigger value="pl">Profit and loss</TabsTrigger>
          <TabsTrigger value="bs">Balance sheet</TabsTrigger>
          <TabsTrigger value="tb">Trial balance</TabsTrigger>
          <TabsTrigger value="gl">General ledger</TabsTrigger>
          <TabsTrigger value="partners">Customer / Vendor balances</TabsTrigger>
          <TabsTrigger value="ebitda">EBITDA</TabsTrigger>
          <TabsTrigger value="cashflow">Cash flow</TabsTrigger>
          <TabsTrigger value="consolidated">Consolidated</TabsTrigger>
          <TabsTrigger value="eliminations">Eliminations</TabsTrigger>
        </TabsList>

        {['pl', 'tb', 'gl', 'ebitda', 'cashflow', 'eliminations'].includes(tab) && (
          <div className="mt-4 flex flex-wrap items-end gap-3 rounded-lg border p-3">
            <div className="flex gap-1.5">
              <Button size="sm" variant="outline" onClick={() => setRange(presetRange('month'))}>This month</Button>
              <Button size="sm" variant="outline" onClick={() => setRange(presetRange('quarter'))}>This quarter</Button>
              <Button size="sm" variant="outline" onClick={() => setRange(presetRange('year'))}>This year</Button>
            </div>
            <div className="space-y-1">
              <Label htmlFor="rep-from" className="text-xs">From</Label>
              <DateInput id="rep-from" value={range.from} onChange={(e) => { setRange((r) => ({ ...r, from: e.target.value })); setGlPage(1); }} className="w-36" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="rep-to" className="text-xs">To</Label>
              <DateInput id="rep-to" value={range.to} onChange={(e) => { setRange((r) => ({ ...r, to: e.target.value })); setGlPage(1); }} className="w-36" />
            </div>
            {rangeErr && <span className="text-xs text-destructive">{rangeErr}</span>}
          </div>
        )}

        <TabsContent value="pl" className="space-y-3 pt-2">
          {tab === 'pl' && <ProfitLossReportView range={range} canExport={canExport} onDrill={drillToGl} />}
        </TabsContent>

        <TabsContent value="bs" className="space-y-3 pt-2">
          {tab === 'bs' && <BalanceSheetReportView canExport={canExport} onDrill={drillToGl} />}
        </TabsContent>

        <TabsContent value="tb" className="space-y-3 pt-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Switch id="tb-hide-zero" checked={hideZero} onCheckedChange={setHideZero} />
              <Label htmlFor="tb-hide-zero" className="text-sm font-normal">Hide zero-balance accounts</Label>
            </div>
            {canExport && (
              <Button
                variant="outline"
                size="sm"
                disabled={!!rangeErr}
                onClick={() => downloadTrialBalanceCsv(range).catch((e) => toast.error(errorMessage(e)))}
              >
                <Download className="mr-1.5 h-4 w-4" /> Export CSV
              </Button>
            )}
          </div>

          {tb.data && !tb.data.balanced && (
            <div role="alert" className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>Trial balance is out of balance. Contact your administrator.</span>
            </div>
          )}

          {tb.isLoading && <div className="flex justify-center p-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>}
          {tb.isError && <p className="text-sm text-destructive">{errorMessage(tb.error)}</p>}

          {tb.data && (
            <div className="rounded-lg border">
              <Table>
                <TableHeader className="erp-table-header">
                  <TableRow>
                    <TableHead className="w-24">Code</TableHead>
                    <TableHead>Account</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead className="text-right">Opening</TableHead>
                    <TableHead className="text-right">Debit</TableHead>
                    <TableHead className="text-right">Credit</TableHead>
                    <TableHead className="text-right">Closing</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {tb.data.lines.length === 0 ? (
                    <TableRow><TableCell colSpan={7} className="py-10 text-center text-muted-foreground">No posted movements in this period.</TableCell></TableRow>
                  ) : (
                    <>
                      {tb.data.lines.map((l) => (
                        <TableRow
                          key={l.account_id ?? l.name}
                          className={`erp-table-row ${l.account_id ? 'cursor-pointer' : ''}`}
                          onClick={() => l.account_id && openGl(l.account_id)}
                        >
                          <TableCell className="font-mono text-xs">{l.code}</TableCell>
                          <TableCell className="font-medium">{l.name}</TableCell>
                          <TableCell className="text-xs text-muted-foreground">{l.account_type_label}</TableCell>
                          <TableCell className="text-right tabular-nums">{formatEtb(l.opening, false)}</TableCell>
                          <TableCell className="text-right tabular-nums">{formatEtb(l.debit, false)}</TableCell>
                          <TableCell className="text-right tabular-nums">{formatEtb(l.credit, false)}</TableCell>
                          <TableCell className="text-right font-medium tabular-nums">{formatEtb(l.closing, false)}</TableCell>
                        </TableRow>
                      ))}
                      <TableRow className="bg-muted/40 font-semibold">
                        <TableCell colSpan={3}>Total (ETB)</TableCell>
                        <TableCell className="text-right tabular-nums">{formatEtb(tb.data.totals.opening)}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatEtb(tb.data.totals.debit)}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatEtb(tb.data.totals.credit)}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatEtb(tb.data.totals.closing)}</TableCell>
                      </TableRow>
                    </>
                  )}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>

        <TabsContent value="gl" className="space-y-3 pt-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Select value={accountId} onValueChange={(v) => { setAccountId(v); setGlPage(1); }}>
                <SelectTrigger aria-label="Account" className="w-80">
                  <SelectValue placeholder="Choose account…" />
                </SelectTrigger>
                <SelectContent>
                  {(accounts.data?.data ?? []).map((a) => (
                    <SelectItem key={a.id} value={a.id}>{a.code} · {a.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {partnerFilter && (
                <Button variant="ghost" size="sm" onClick={() => { setPartnerFilter(''); setGlPage(1); }}>
                  Clear partner filter
                </Button>
              )}
            </div>
            {canExport && accountId && (
              <Button
                variant="outline"
                size="sm"
                disabled={!!rangeErr}
                onClick={() => downloadGeneralLedgerCsv(accountId, { ...range, ...(partnerFilter ? { partner_id: partnerFilter } : {}) }).catch((e) => toast.error(errorMessage(e)))}
              >
                <Download className="mr-1.5 h-4 w-4" /> Export CSV
              </Button>
            )}
          </div>

          {gl.isLoading && <div className="flex justify-center p-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>}
          {gl.isError && <p className="text-sm text-destructive">{errorMessage(gl.error)}</p>}

          {gl.data && (
            <>
              <div className="grid gap-3 sm:grid-cols-4">
                <div className="rounded-md border p-3 text-sm">
                  <p className="text-xs text-muted-foreground">Opening</p>
                  <p className="font-semibold tabular-nums">{formatEtb(gl.data.opening)}</p>
                </div>
                <div className="rounded-md border p-3 text-sm">
                  <p className="text-xs text-muted-foreground">Debit</p>
                  <p className="font-semibold tabular-nums">{formatEtb(gl.data.debit)}</p>
                </div>
                <div className="rounded-md border p-3 text-sm">
                  <p className="text-xs text-muted-foreground">Credit</p>
                  <p className="font-semibold tabular-nums">{formatEtb(gl.data.credit)}</p>
                </div>
                <div className="rounded-md border p-3 text-sm">
                  <p className="text-xs text-muted-foreground">Closing</p>
                  <p className="font-semibold tabular-nums">{formatEtb(gl.data.closing)}</p>
                </div>
              </div>

              <div className="rounded-lg border">
                <Table>
                  <TableHeader className="erp-table-header">
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Entry</TableHead>
                      <TableHead>Partner</TableHead>
                      <TableHead>Label</TableHead>
                      <TableHead className="text-right">Debit</TableHead>
                      <TableHead className="text-right">Credit</TableHead>
                      <TableHead className="text-right">Balance</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {gl.data.data.length === 0 ? (
                      <TableRow><TableCell colSpan={7} className="py-10 text-center text-muted-foreground">No movements in this period.</TableCell></TableRow>
                    ) : (
                      gl.data.data.map((l) => {
                        const src = accountingSourceLink(l.source_model, l.source_id);
                        return (
                          <TableRow key={l.id} className="erp-table-row">
                            <TableCell className="text-xs">{l.entry_date}</TableCell>
                            <TableCell className="text-xs">
                              <Link className="font-mono font-medium text-primary hover:underline" to={`/accounting/entries/${l.entry_id}`}>
                                {l.entry_name ?? l.journal_code}
                              </Link>
                              {src && (
                                <Link className="ml-2 text-muted-foreground hover:underline" to={src}>(doc)</Link>
                              )}
                            </TableCell>
                            <TableCell className="text-sm">{l.partner_name ?? '—'}</TableCell>
                            <TableCell className="text-sm">{l.label || l.ref || '—'}</TableCell>
                            <TableCell className="text-right tabular-nums">{Number(l.debit) > 0 ? formatEtb(l.debit, false) : ''}</TableCell>
                            <TableCell className="text-right tabular-nums">{Number(l.credit) > 0 ? formatEtb(l.credit, false) : ''}</TableCell>
                            <TableCell className="text-right font-medium tabular-nums">{formatEtb(l.balance, false)}</TableCell>
                          </TableRow>
                        );
                      })
                    )}
                  </TableBody>
                </Table>
              </div>

              {gl.data.meta.total > gl.data.meta.limit && (
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Page {gl.data.meta.page} of {Math.ceil(gl.data.meta.total / gl.data.meta.limit)} ({gl.data.meta.total} lines)</span>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" disabled={glPage <= 1} onClick={() => setGlPage((p) => p - 1)}>Previous</Button>
                    <Button variant="outline" size="sm" disabled={glPage * gl.data.meta.limit >= gl.data.meta.total} onClick={() => setGlPage((p) => p + 1)}>Next</Button>
                  </div>
                </div>
              )}
            </>
          )}
        </TabsContent>

        <TabsContent value="partners" className="space-y-3 pt-2">
          <div className="flex flex-wrap items-end gap-3">
            <Select value={partnerKind} onValueChange={(v) => setPartnerKind(v as 'receivable' | 'payable')}>
              <SelectTrigger aria-label="Balance kind" className="w-48"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="receivable">Customer receivables</SelectItem>
                <SelectItem value="payable">Vendor payables</SelectItem>
              </SelectContent>
            </Select>
            <div className="space-y-1">
              <Label htmlFor="pb-asof" className="text-xs">As of</Label>
              <DateInput id="pb-asof" value={asOf} onChange={(e) => setAsOf(e.target.value)} className="w-36" />
            </div>
          </div>

          {partners.isLoading && <div className="flex justify-center p-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>}
          {partners.isError && <p className="text-sm text-destructive">{errorMessage(partners.error)}</p>}

          {partners.data && (
            <div className="rounded-lg border">
              <Table>
                <TableHeader className="erp-table-header">
                  <TableRow>
                    <TableHead>{partnerKind === 'payable' ? 'Vendor' : 'Customer'}</TableHead>
                    <TableHead className="text-right">Balance</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {partners.data.data.length === 0 ? (
                    <TableRow><TableCell colSpan={2} className="py-10 text-center text-muted-foreground">No open balances as of {partners.data.as_of}.</TableCell></TableRow>
                  ) : (
                    <>
                      {partners.data.data.map((r) => (
                        <TableRow
                          key={r.partner_id ?? r.partner_name}
                          className="erp-table-row cursor-pointer"
                          onClick={() => openPartnerGl(r.partner_id)}
                        >
                          <TableCell className="font-medium">
                            {r.partner_name}
                            {r.partner_id && (
                              <Link
                                to={`/accounting/statements/${r.partner_id}?kind=${partnerKind}&to=${asOf}`}
                                onClick={(e) => e.stopPropagation()}
                                className="ml-2 text-xs font-normal text-primary hover:underline"
                              >
                                Statement
                              </Link>
                            )}
                          </TableCell>
                          <TableCell className="text-right font-medium tabular-nums">{formatEtb(r.balance)}</TableCell>
                        </TableRow>
                      ))}
                      <TableRow className="bg-muted/40 font-semibold">
                        <TableCell>Total</TableCell>
                        <TableCell className="text-right tabular-nums">{formatEtb(partners.data.total)}</TableCell>
                      </TableRow>
                    </>
                  )}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>
        <TabsContent value="ebitda" className="space-y-3 pt-2">
          {ebitda.isLoading && <div className="flex justify-center p-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>}
          {ebitda.isError && <p className="text-sm text-destructive">{errorMessage(ebitda.error)}</p>}
          {ebitda.data && <ReportSummary data={ebitda.data} keys={['operating_profit', 'depreciation', 'amortization', 'interest_expense', 'tax_expense', 'ebitda']} />}
        </TabsContent>

        <TabsContent value="cashflow" className="space-y-3 pt-2">
          {cashflow.isLoading && <div className="flex justify-center p-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>}
          {cashflow.isError && <p className="text-sm text-destructive">{errorMessage(cashflow.error)}</p>}
          {cashflow.data && <ReportSummary data={cashflow.data} keys={['operating', 'investing', 'financing', 'net_change', 'opening_cash', 'closing_cash']} />}
        </TabsContent>

        <TabsContent value="consolidated" className="space-y-3 pt-2">
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label htmlFor="consol-asof" className="text-xs">As of</Label>
              <DateInput id="consol-asof" value={asOf} onChange={(e) => setAsOf(e.target.value)} className="w-36" />
            </div>
          </div>
          {consolidated.isLoading && <div className="flex justify-center p-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>}
          {consolidated.isError && <p className="text-sm text-destructive">{errorMessage(consolidated.error)}</p>}
          {consolidated.data && <GenericTable data={consolidated.data} />}
        </TabsContent>

        <TabsContent value="eliminations" className="space-y-3 pt-2">
          {eliminations.isLoading && <div className="flex justify-center p-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>}
          {eliminations.isError && <p className="text-sm text-destructive">{errorMessage(eliminations.error)}</p>}
          {eliminations.data && <GenericTable data={eliminations.data} />}
        </TabsContent>
      </Tabs>
    </div>
  );
}

function ReportSummary({ data, keys }: { data: Record<string, unknown>; keys: string[] }) {
  return (
    <div className="rounded-lg border bg-card p-4 space-y-2">
      {keys.map((k) => {
        const v = data[k];
        if (v === undefined) return null;
        const label = k.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
        return (
          <div key={k} className="flex items-center justify-between py-1 border-b last:border-0">
            <span className="text-sm">{label}</span>
            <span className="font-semibold tabular-nums">{typeof v === 'number' ? formatEtb(v) : String(v ?? '—')}</span>
          </div>
        );
      })}
    </div>
  );
}

function GenericTable({ data }: { data: Record<string, unknown> }) {
  const lines = Array.isArray(data.lines) ? data.lines as Record<string, unknown>[] : [];
  if (!lines.length) return <p className="text-sm text-muted-foreground">No data for this period.</p>;
  const cols = Object.keys(lines[0]);
  return (
    <div className="rounded-lg border overflow-auto">
      <Table>
        <TableHeader className="erp-table-header">
          <TableRow>
            {cols.map((c) => <TableHead key={c}>{c.replace(/_/g, ' ')}</TableHead>)}
          </TableRow>
        </TableHeader>
        <TableBody>
          {lines.map((row, i) => (
            <TableRow key={i} className="erp-table-row">
              {cols.map((c) => <TableCell key={c} className="tabular-nums">{row[c] === null ? '—' : String(row[c])}</TableCell>)}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
