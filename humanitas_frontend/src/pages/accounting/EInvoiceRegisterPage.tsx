import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Download, FileSpreadsheet, Loader2, Printer, RefreshCw, Search } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DateInput } from '@/components/ui/date-input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { ALL_OPTION, fromAllOption, toAllOption } from '@/lib/selectAll';
import {
  REGISTER_DOCUMENT_LABELS,
  REGISTER_STATUS_LABELS,
  amount,
  downloadEimsRegister,
  useEimsDaily,
  useEimsRegister,
  type DailySystem,
  type RegisterDocumentType,
  type RegisterFilters,
  type RegisterStatus,
} from '@/hooks/useEimsReports';

const money = (v: string | number | null | undefined) =>
  amount(v).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const STATUS_TONE: Record<RegisterStatus, string> = {
  registered: 'text-success-foreground',
  ready: 'text-muted-foreground',
  pending: 'text-warning-foreground',
  queued: 'text-warning-foreground',
  refused: 'text-destructive',
  cancelled: 'text-muted-foreground line-through',
};

/**
 * Accounting -> E-invoice register: every document that goes to MoR with its IRN, status and QR,
 * and the daily X (today, running) / Z (a closed day) summary per source system. Days are MoR's:
 * Ethiopian time.
 */
export default function EInvoiceRegisterPage() {
  const [tab, setTab] = useState('register');
  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="E-invoice register"
        description="Every document sent to MoR, with its IRN and status, and the daily X/Z summary per source system (MoR days, Ethiopian time)."
        breadcrumbs={[{ label: 'Accounting', href: '/accounting' }, { label: 'E-invoice register' }]}
      />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="print:hidden">
          <TabsTrigger value="register">Register</TabsTrigger>
          <TabsTrigger value="daily">Daily X/Z report</TabsTrigger>
        </TabsList>
        <TabsContent value="register" className="mt-4"><RegisterTab /></TabsContent>
        <TabsContent value="daily" className="mt-4"><DailyTab /></TabsContent>
      </Tabs>
    </div>
  );
}

function RegisterTab() {
  const { hasPermission } = useAuth();
  const [f, setF] = useState<RegisterFilters>({ page: 1, limit: 50 });
  const [search, setSearch] = useState('');
  const [exporting, setExporting] = useState<'csv' | 'xlsx' | null>(null);
  const reg = useEimsRegister(f);
  const set = (patch: Partial<RegisterFilters>) => setF((x) => ({ ...x, ...patch, page: patch.page ?? 1 }));
  const total = reg.data?.meta.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / (f.limit ?? 50)));
  const exportAs = (format: 'csv' | 'xlsx') => {
    setExporting(format);
    downloadEimsRegister(format, f).catch((e) => toast.error(errorMessage(e))).finally(() => setExporting(null));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); set({ search: search.trim() || undefined }); }}>
          <div className="space-y-1">
            <Label htmlFor="reg-search">Search</Label>
            <Input id="reg-search" className="w-64" placeholder="Document, IRN, buyer, TIN…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Tooltip>
            <TooltipTrigger asChild><Button type="submit" size="icon" variant="outline" aria-label="Search"><Search className="h-4 w-4" /></Button></TooltipTrigger>
            <TooltipContent>Search</TooltipContent>
          </Tooltip>
        </form>
        <div className="space-y-1">
          <Label>Status</Label>
          <Select value={toAllOption(f.status)} onValueChange={(v) => set({ status: (fromAllOption(v) || undefined) as RegisterStatus | undefined })}>
            <SelectTrigger className="w-48" aria-label="Status"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_OPTION}>Any status</SelectItem>
              {(Object.keys(REGISTER_STATUS_LABELS) as RegisterStatus[]).map((s) => <SelectItem key={s} value={s}>{REGISTER_STATUS_LABELS[s]}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label>Document</Label>
          <Select value={toAllOption(f.document_type)} onValueChange={(v) => set({ document_type: (fromAllOption(v) || undefined) as RegisterDocumentType | undefined })}>
            <SelectTrigger className="w-40" aria-label="Document type"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_OPTION}>All documents</SelectItem>
              {(Object.keys(REGISTER_DOCUMENT_LABELS) as RegisterDocumentType[]).map((d) => <SelectItem key={d} value={d}>{REGISTER_DOCUMENT_LABELS[d]}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="reg-from">From</Label>
          <DateInput id="reg-from" value={f.from ?? ''} onChange={(e) => set({ from: e.target.value || undefined })} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="reg-to">To</Label>
          <DateInput id="reg-to" value={f.to ?? ''} onChange={(e) => set({ to: e.target.value || undefined })} />
        </div>
        {hasPermission('export_einvoice_reports') && (
          <div className="ml-auto flex gap-2">
            <Button variant="outline" size="sm" disabled={exporting !== null || !total} onClick={() => exportAs('csv')}>
              {exporting === 'csv' ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Download className="mr-1 h-4 w-4" />} CSV
            </Button>
            <Button variant="outline" size="sm" disabled={exporting !== null || !total} onClick={() => exportAs('xlsx')}>
              {exporting === 'xlsx' ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <FileSpreadsheet className="mr-1 h-4 w-4" />} Excel
            </Button>
          </div>
        )}
        <Tooltip>
          <TooltipTrigger asChild>
            <Button size="icon" variant="ghost" aria-label="Refresh" onClick={() => { void reg.refetch(); }}><RefreshCw className="h-4 w-4" /></Button>
          </TooltipTrigger>
          <TooltipContent>Refresh</TooltipContent>
        </Tooltip>
      </div>

      {reg.isError && <p className="text-sm text-destructive">{errorMessage(reg.error)}</p>}
      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>MoR date</TableHead><TableHead>Document</TableHead><TableHead>Buyer</TableHead>
              <TableHead className="text-right">Before tax</TableHead><TableHead className="text-right">Tax</TableHead><TableHead className="text-right">Total</TableHead>
              <TableHead>Status</TableHead><TableHead>IRN</TableHead><TableHead className="text-right">Counter</TableHead><TableHead>System</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {reg.isLoading && <TableRow><TableCell colSpan={10} className="py-8 text-center"><Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" /></TableCell></TableRow>}
            {reg.data && reg.data.data.length === 0 && <TableRow><TableCell colSpan={10} className="py-8 text-center text-muted-foreground">No document matches.</TableCell></TableRow>}
            {reg.data?.data.map((r) => (
              <TableRow key={r.id} className="erp-table-row">
                <TableCell className="whitespace-nowrap text-xs">{r.mor_day ?? '—'}</TableCell>
                <TableCell className="text-xs">
                  <Link className="font-medium text-primary hover:underline" to={`/invoicing/invoices/${r.id}`}>{r.name}</Link>
                  <span className="block text-muted-foreground">{REGISTER_DOCUMENT_LABELS[r.document_type] ?? r.document_type} · {r.transaction_type}</span>
                </TableCell>
                <TableCell className="text-xs">{r.customer_name ?? '—'}{r.customer_tin && <span className="block text-muted-foreground">TIN {r.customer_tin}</span>}</TableCell>
                <TableCell className="text-right text-xs tabular-nums">{money(r.amount_untaxed)}</TableCell>
                <TableCell className="text-right text-xs tabular-nums">{money(r.amount_tax)}</TableCell>
                <TableCell className="text-right text-xs font-medium tabular-nums">{money(r.amount_total)} <span className="text-muted-foreground">{r.currency}</span></TableCell>
                <TableCell className="text-xs">
                  <Badge variant="outline" className={STATUS_TONE[r.status]}>{REGISTER_STATUS_LABELS[r.status] ?? r.status}</Badge>
                  {r.eims_error_code && r.status !== 'registered' && <span className="mt-0.5 block max-w-56 truncate text-destructive" title={r.eims_error_message ?? ''}>{r.eims_error_code}: {r.eims_error_message}</span>}
                </TableCell>
                <TableCell className="max-w-40 truncate font-mono text-[11px]" title={r.irn ?? ''}>{r.irn ?? '—'}</TableCell>
                <TableCell className="text-right text-xs tabular-nums">{r.invoice_counter ?? '—'}</TableCell>
                <TableCell className="text-xs">{r.eims_system_number ?? '—'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
          {reg.data && reg.data.data.length > 0 && (
            <TableFooter>
              <TableRow>
                <TableCell colSpan={3} className="text-xs font-medium">Registered, net of credit notes ({total} documents)</TableCell>
                <TableCell className="text-right text-xs tabular-nums">{money(reg.data.totals.untaxed)}</TableCell>
                <TableCell className="text-right text-xs tabular-nums">{money(reg.data.totals.tax)}</TableCell>
                <TableCell className="text-right text-xs font-semibold tabular-nums">{money(reg.data.totals.total)}</TableCell>
                <TableCell colSpan={4} />
              </TableRow>
            </TableFooter>
          )}
        </Table>
      </div>
      {total > (f.limit ?? 50) && (
        <div className="flex items-center justify-end gap-2 text-sm text-muted-foreground">
          <span>Page {f.page ?? 1} of {pages}</span>
          <Button size="icon" variant="outline" aria-label="Previous page" title="Previous page" disabled={(f.page ?? 1) <= 1}
            onClick={() => set({ page: (f.page ?? 1) - 1 })}><ChevronLeft className="h-4 w-4" /></Button>
          <Button size="icon" variant="outline" aria-label="Next page" title="Next page" disabled={(f.page ?? 1) >= pages}
            onClick={() => set({ page: (f.page ?? 1) + 1 })}><ChevronRight className="h-4 w-4" /></Button>
        </div>
      )}
    </div>
  );
}

function DailyTab() {
  const [date, setDate] = useState<string | undefined>(undefined);
  const daily = useEimsDaily(date);
  const d = daily.data;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3 print:hidden">
        <div className="space-y-1">
          <Label htmlFor="daily-date">Day</Label>
          <DateInput id="daily-date" value={date ?? d?.date ?? ''} onChange={(e) => setDate(e.target.value || undefined)} />
        </div>
        <Button variant="outline" size="sm" onClick={() => setDate(undefined)}>Today</Button>
        <div className="ml-auto flex gap-2">
          <Button variant="outline" size="sm" disabled={!d} onClick={() => window.print()}><Printer className="mr-1 h-4 w-4" /> Print</Button>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button size="icon" variant="ghost" aria-label="Refresh" onClick={() => { void daily.refetch(); }}><RefreshCw className="h-4 w-4" /></Button>
            </TooltipTrigger>
            <TooltipContent>Refresh</TooltipContent>
          </Tooltip>
        </div>
      </div>
      {daily.isLoading && <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" />}
      {daily.isError && <p className="text-sm text-destructive">{errorMessage(daily.error)}</p>}
      {d && (
        <>
          <div className="flex items-center gap-3">
            <Badge variant="outline" className={d.closed ? '' : 'text-warning-foreground'}>{d.kind === 'Z' ? 'Z report (day closed)' : 'X report (day still running)'}</Badge>
            <span className="text-sm text-muted-foreground">{d.date} · printed {new Date(d.generated_at).toLocaleString()}</span>
          </div>
          {d.systems.length === 0 && <p className="rounded-lg border p-8 text-center text-sm text-muted-foreground">Nothing was sent to MoR on this day.</p>}
          {d.systems.map((s) => <SystemCard key={s.system_number ?? 'none'} s={s} />)}
        </>
      )}
    </div>
  );
}

function SystemCard({ s }: { s: DailySystem }) {
  const t = s.totals;
  return (
    <section className="space-y-3 rounded-lg border p-4 break-inside-avoid">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold">Source system {s.system_number ?? '(not set)'}</h3>
        <span className="text-xs text-muted-foreground">
          {s.first ? `Counters ${s.first.counter ?? '—'} to ${s.last?.counter ?? '—'} · first ${s.first.name}, last ${s.last?.name ?? '—'}` : 'No registered document'}
        </span>
      </div>
      <div className="grid gap-3 sm:grid-cols-4">
        <Kpi label="Registered documents" value={String(t.registered)} />
        <Kpi label="Net before tax" value={money(t.net_untaxed)} />
        <Kpi label="Net tax" value={money(t.net_tax)} />
        <Kpi label="Net total" value={money(t.net_total)} strong />
      </div>
      {(t.ready > 0 || t.queued > 0 || t.refused > 0) && (
        <p className="text-xs text-warning-foreground">
          Still to settle: {t.ready} waiting to be sent, {t.queued} in the WORM queue, {t.refused} refused by MoR.
        </p>
      )}
      <Table>
        <TableHeader className="erp-table-header">
          <TableRow>
            <TableHead>Document</TableHead><TableHead className="text-right">Registered</TableHead><TableHead className="text-right">Before tax</TableHead>
            <TableHead className="text-right">Tax</TableHead><TableHead className="text-right">Total</TableHead><TableHead className="text-right">Cancelled</TableHead>
            <TableHead className="text-right">Counters</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {s.documents.map((x) => (
            <TableRow key={x.document_type}>
              <TableCell className="text-xs">{x.label}</TableCell>
              <TableCell className="text-right text-xs tabular-nums">{x.registered}</TableCell>
              <TableCell className="text-right text-xs tabular-nums">{money(x.untaxed)}</TableCell>
              <TableCell className="text-right text-xs tabular-nums">{money(x.tax)}</TableCell>
              <TableCell className="text-right text-xs tabular-nums">{money(x.total)}</TableCell>
              <TableCell className="text-right text-xs tabular-nums">{x.cancelled ? `${x.cancelled} (${money(x.cancelled_total)})` : '—'}</TableCell>
              <TableCell className="text-right text-xs tabular-nums">{x.first_counter !== null ? `${x.first_counter}–${x.last_counter}` : '—'}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <div className="grid gap-4 md:grid-cols-2">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow><TableHead>Tax code</TableHead><TableHead className="text-right">Base</TableHead><TableHead className="text-right">Tax</TableHead></TableRow>
          </TableHeader>
          <TableBody>
            {s.taxes.map((x) => (
              <TableRow key={x.tax_code}>
                <TableCell className="text-xs">{x.tax_code}</TableCell>
                <TableCell className="text-right text-xs tabular-nums">{money(x.base)}</TableCell>
                <TableCell className="text-right text-xs tabular-nums">{money(x.tax)}</TableCell>
              </TableRow>
            ))}
            {!s.taxes.length && <TableRow><TableCell colSpan={3} className="text-center text-xs text-muted-foreground">No tax</TableCell></TableRow>}
          </TableBody>
        </Table>
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow><TableHead>Receipts by payment</TableHead><TableHead className="text-right">Registered</TableHead><TableHead className="text-right">Collected</TableHead><TableHead className="text-right">Waiting</TableHead></TableRow>
          </TableHeader>
          <TableBody>
            {s.receipts.map((x) => (
              <TableRow key={x.payment_mode}>
                <TableCell className="text-xs">{x.payment_mode}</TableCell>
                <TableCell className="text-right text-xs tabular-nums">{x.registered}</TableCell>
                <TableCell className="text-right text-xs tabular-nums">{money(x.collected)}</TableCell>
                <TableCell className="text-right text-xs tabular-nums">{x.waiting + x.refused || '—'}</TableCell>
              </TableRow>
            ))}
            {!s.receipts.length && <TableRow><TableCell colSpan={4} className="text-center text-xs text-muted-foreground">No receipt</TableCell></TableRow>}
          </TableBody>
          {s.receipts.length > 0 && (
            <TableFooter>
              <TableRow><TableCell className="text-xs font-medium">Collected</TableCell><TableCell /><TableCell className="text-right text-xs font-semibold tabular-nums">{money(t.collected)}</TableCell><TableCell /></TableRow>
            </TableFooter>
          )}
        </Table>
      </div>
    </section>
  );
}

function Kpi({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="rounded-md border p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`mt-1 tabular-nums ${strong ? 'text-lg font-semibold' : 'text-base font-medium'}`}>{value}</div>
    </div>
  );
}
