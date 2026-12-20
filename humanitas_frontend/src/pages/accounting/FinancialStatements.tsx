import { useState } from 'react';
import { AlertTriangle, Download, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { DateInput } from '@/components/ui/date-input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { errorMessage } from '@/lib/errors';
import {
  comparisonRange,
  downloadBalanceSheetCsv,
  downloadProfitAndLossCsv,
  formatEtb,
  oneYearEarlier,
  useBalanceSheet,
  useProfitAndLoss,
  validateReportRange,
  type PlComparison,
  type StatementSection,
  type StatementTotal,
} from '@/hooks/useAccounting';

type Drill = (accountId: string, range: { from: string; to: string }) => void;

const Spinner = () => <div className="flex justify-center p-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;

/** One statement table: sections with account lines and totals, subtotal rows placed after a section. */
function StatementTable({
  sections, totals, after, headers, onDrill,
}: {
  sections: StatementSection[];
  totals: StatementTotal[];
  /** Totals shown right after a section (key -> total keys); the rest go at the end. */
  after: Record<string, string[]>;
  headers: string[];
  onDrill: (accountId: string) => void;
}) {
  const compare = headers.length > 1;
  const placed = new Set(Object.values(after).flat());
  const totalRow = (t: StatementTotal, strong = false) => (
    <TableRow key={`t-${t.key}`} className={strong ? 'bg-muted/60 font-semibold' : 'bg-muted/30 font-semibold'}>
      <TableCell colSpan={2}>{t.label}</TableCell>
      <TableCell className="text-right tabular-nums">{formatEtb(t.amount)}</TableCell>
      {compare && <TableCell className="text-right tabular-nums text-muted-foreground">{formatEtb(t.compare ?? '0')}</TableCell>}
    </TableRow>
  );
  return (
    <div className="rounded-lg border">
      <Table>
        <TableHeader className="erp-table-header">
          <TableRow>
            <TableHead className="w-24">Code</TableHead>
            <TableHead>Account</TableHead>
            {headers.map((h) => <TableHead key={h} className="text-right">{h}</TableHead>)}
          </TableRow>
        </TableHeader>
        <TableBody>
          {sections.map((s) => (
            <SectionRows key={s.key} section={s} compare={compare} onDrill={onDrill}>
              {(after[s.key] ?? []).map((k) => totals.find((t) => t.key === k)).filter(Boolean).map((t) => totalRow(t!))}
            </SectionRows>
          ))}
          {totals.filter((t) => !placed.has(t.key)).map((t) => totalRow(t, true))}
        </TableBody>
      </Table>
    </div>
  );
}

function SectionRows({ section, compare, onDrill, children }: { section: StatementSection; compare: boolean; onDrill: (id: string) => void; children?: React.ReactNode }) {
  return (
    <>
      <TableRow className="hover:bg-transparent">
        <TableCell colSpan={compare ? 4 : 3} className="pt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{section.label}</TableCell>
      </TableRow>
      {section.lines.length === 0 && (
        <TableRow><TableCell colSpan={compare ? 4 : 3} className="text-xs text-muted-foreground">Nothing in this section.</TableCell></TableRow>
      )}
      {section.lines.map((l) => (
        <TableRow
          key={l.account_id ?? l.key ?? l.name}
          className={l.account_id ? 'erp-table-row cursor-pointer' : 'erp-table-row'}
          onClick={l.account_id ? () => onDrill(l.account_id!) : undefined}
          title={l.account_id ? 'Open in the general ledger' : undefined}
        >
          <TableCell className="font-mono text-xs">{l.code}</TableCell>
          <TableCell className={l.account_id ? 'font-medium' : 'italic'}>{l.name}</TableCell>
          <TableCell className="text-right tabular-nums">{formatEtb(l.amount, false)}</TableCell>
          {compare && <TableCell className="text-right tabular-nums text-muted-foreground">{formatEtb(l.compare ?? '0', false)}</TableCell>}
        </TableRow>
      ))}
      <TableRow className="font-medium">
        <TableCell />
        <TableCell>Total {section.label.toLowerCase()}</TableCell>
        <TableCell className="text-right tabular-nums">{formatEtb(section.total, false)}</TableCell>
        {compare && <TableCell className="text-right tabular-nums text-muted-foreground">{formatEtb(section.compare_total ?? '0', false)}</TableCell>}
      </TableRow>
      {children}
    </>
  );
}

/** Statement of profit or loss for the page's date range, with an optional comparison period. */
export function ProfitLossReportView({ range, canExport, onDrill }: { range: { from: string; to: string }; canExport: boolean; onDrill: Drill }) {
  const [mode, setMode] = useState<PlComparison>('none');
  const [hideZero, setHideZero] = useState(true);
  const compare = comparisonRange(range, mode);
  const q = useProfitAndLoss({ from: range.from, to: range.to, compare, hide_zero: hideZero });
  const rangeErr = validateReportRange(range.from, range.to);
  const headers = [`${range.from} – ${range.to}`, ...(compare ? [`${compare.from} – ${compare.to}`] : [])];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <Select value={mode} onValueChange={(v) => setMode(v as PlComparison)}>
            <SelectTrigger aria-label="Comparison" className="w-56"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">No comparison</SelectItem>
              <SelectItem value="previous_period">Compare with previous period</SelectItem>
              <SelectItem value="previous_year">Compare with same period last year</SelectItem>
            </SelectContent>
          </Select>
          <div className="flex items-center gap-2">
            <Switch id="pl-hide-zero" checked={hideZero} onCheckedChange={setHideZero} />
            <Label htmlFor="pl-hide-zero" className="text-sm font-normal">Hide zero accounts</Label>
          </div>
        </div>
        {canExport && (
          <Button variant="outline" size="sm" disabled={!!rangeErr} onClick={() => downloadProfitAndLossCsv({ ...range, compare }).catch((e) => toast.error(errorMessage(e)))}>
            <Download className="mr-1.5 h-4 w-4" /> Export CSV
          </Button>
        )}
      </div>
      {q.isLoading && <Spinner />}
      {q.isError && <p className="text-sm text-destructive">{errorMessage(q.error)}</p>}
      {q.data && !q.data.consistent && (
        <div role="alert" className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <AlertTriangle className="h-4 w-4 shrink-0" /> The statement does not match the ledger. Contact your administrator.
        </div>
      )}
      {q.data && (
        <StatementTable
          sections={q.data.sections}
          totals={q.data.totals}
          after={{ cost_of_sales: ['gross_profit'] }}
          headers={headers}
          onDrill={(id) => onDrill(id, range)}
        />
      )}
    </div>
  );
}

/** Statement of financial position on a date, with an optional comparison one year earlier. */
export function BalanceSheetReportView({ canExport, onDrill }: { canExport: boolean; onDrill: Drill }) {
  const [asOf, setAsOf] = useState(() => new Date().toISOString().slice(0, 10));
  const [compareOn, setCompareOn] = useState(false);
  const [hideZero, setHideZero] = useState(true);
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(asOf);
  const compareAsOf = compareOn && valid ? oneYearEarlier(asOf) : null;
  const q = useBalanceSheet({ as_of: asOf, compare_as_of: compareAsOf, hide_zero: hideZero });
  const headers = [asOf, ...(compareAsOf ? [compareAsOf] : [])];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-4">
          <div className="space-y-1">
            <Label htmlFor="bs-asof" className="text-xs">As of</Label>
            <DateInput id="bs-asof" value={asOf} onChange={(e) => setAsOf(e.target.value)} className="w-36" />
          </div>
          <div className="flex items-center gap-2 pb-2">
            <Switch id="bs-compare" checked={compareOn} onCheckedChange={setCompareOn} />
            <Label htmlFor="bs-compare" className="text-sm font-normal">Compare with one year earlier</Label>
          </div>
          <div className="flex items-center gap-2 pb-2">
            <Switch id="bs-hide-zero" checked={hideZero} onCheckedChange={setHideZero} />
            <Label htmlFor="bs-hide-zero" className="text-sm font-normal">Hide zero accounts</Label>
          </div>
        </div>
        {canExport && (
          <Button variant="outline" size="sm" disabled={!valid} onClick={() => downloadBalanceSheetCsv({ as_of: asOf, compare_as_of: compareAsOf }).catch((e) => toast.error(errorMessage(e)))}>
            <Download className="mr-1.5 h-4 w-4" /> Export CSV
          </Button>
        )}
      </div>
      {q.isLoading && <Spinner />}
      {q.isError && <p className="text-sm text-destructive">{errorMessage(q.error)}</p>}
      {q.data && !q.data.balanced && (
        <div role="alert" className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <AlertTriangle className="h-4 w-4 shrink-0" /> Assets differ from liabilities and equity by {formatEtb(q.data.difference)}. Contact your administrator.
        </div>
      )}
      {q.data && (
        <StatementTable
          sections={q.data.sections}
          totals={q.data.totals}
          after={{ non_current_assets: ['total_assets'], non_current_liabilities: ['total_liabilities'] }}
          headers={headers}
          onDrill={(id) => onDrill(id, { from: q.data!.fiscal_year_start, to: asOf })}
        />
      )}
    </div>
  );
}
