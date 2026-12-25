import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Copy, Download, Eye, FileSpreadsheet, Loader2, RefreshCw, Search } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DateInput } from '@/components/ui/date-input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { errorMessage } from '@/lib/errors';
import { ALL_OPTION, fromAllOption, toAllOption } from '@/lib/selectAll';
import { EIMS_DOCUMENT_LABELS as DOC_LABELS, downloadEimsLog, eimsActionLabel, useEimsLog, useEimsLogEntry, type EimsLogFilters, type EimsLogRow } from '@/hooks/useEimsCertificates';


function resultBadge(a: Pick<EimsLogRow, 'success' | 'mor_code' | 'http_status'>) {
  return (
    <Badge variant="outline" className={a.success ? 'text-success-foreground' : 'text-destructive'}>
      {a.success ? 'OK' : a.mor_code ?? (a.http_status ? `HTTP ${a.http_status}` : 'Failed')}
    </Badge>
  );
}

/**
 * Accounting -> E-invoicing log: every exchange with MoR (invoices, credit and debit notes, sales
 * and withholding receipts, cancellations, bulk runs, sign-ins) and with INSA, with the buyer and
 * the exact request and response. Signatures, tokens and keys are removed before storing.
 */
export default function EInvoicingLogPage() {
  const [f, setF] = useState<EimsLogFilters>({ page: 1, limit: 50 });
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [exporting, setExporting] = useState<'csv' | 'xlsx' | null>(null);
  const log = useEimsLog(f);
  const exportAs = (format: 'csv' | 'xlsx') => {
    setExporting(format);
    downloadEimsLog(format, f).catch((e) => toast.error(errorMessage(e))).finally(() => setExporting(null));
  };
  const set = (patch: Partial<EimsLogFilters>) => setF((x) => ({ ...x, ...patch, page: patch.page ?? 1 }));
  const total = log.data?.meta.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / (f.limit ?? 50)));

  return (
    <div className="space-y-4 p-6">
      <PageHeader title="E-invoicing log" description="Every request sent to MoR and INSA and every answer, with the customer and the exact payloads." />

      <div className="flex flex-wrap items-end gap-3">
        <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); set({ search: search.trim() || undefined }); }}>
          <div className="space-y-1">
            <Label htmlFor="log-search">Search</Label>
            <Input id="log-search" className="w-64" placeholder="Invoice, IRN, RRN, customer, TIN…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Tooltip>
            <TooltipTrigger asChild><Button type="submit" size="icon" variant="outline" aria-label="Search"><Search className="h-4 w-4" /></Button></TooltipTrigger>
            <TooltipContent>Search</TooltipContent>
          </Tooltip>
        </form>
        <div className="space-y-1">
          <Label>Request</Label>
          <Select value={toAllOption(f.action)} onValueChange={(v) => set({ action: fromAllOption(v) || undefined })}>
            <SelectTrigger className="w-56" aria-label="Request"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_OPTION}>All requests</SelectItem>
              {(log.data?.actions ?? []).map((a) => <SelectItem key={a.action} value={a.action}>{eimsActionLabel(a.action)} ({a.n})</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label>Document</Label>
          <Select value={toAllOption(f.document_type)} onValueChange={(v) => set({ document_type: fromAllOption(v) || undefined })}>
            <SelectTrigger className="w-48" aria-label="Document type"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_OPTION}>All documents</SelectItem>
              {(log.data?.document_types ?? Object.keys(DOC_LABELS).map((d) => ({ document_type: d, n: null as number | null }))).map((d) => (
                <SelectItem key={d.document_type} value={d.document_type}>{DOC_LABELS[d.document_type] ?? d.document_type}{d.n !== null && d.n !== undefined ? ` (${d.n})` : ''}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label>Result</Label>
          <Select value={toAllOption(f.result)} onValueChange={(v) => set({ result: (fromAllOption(v) || undefined) as EimsLogFilters['result'] })}>
            <SelectTrigger className="w-36" aria-label="Result"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_OPTION}>Any result</SelectItem>
              <SelectItem value="ok">OK</SelectItem>
              <SelectItem value="failed">Failed</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="log-from">From</Label>
          <DateInput id="log-from" value={f.from ?? ''} onChange={(e) => set({ from: e.target.value || undefined })} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="log-to">To</Label>
          <DateInput id="log-to" value={f.to ?? ''} onChange={(e) => set({ to: e.target.value || undefined })} />
        </div>
        <div className="ml-auto flex gap-2">
          <Button variant="outline" size="sm" disabled={exporting !== null || !total} onClick={() => exportAs('csv')}>
            {exporting === 'csv' ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Download className="mr-1 h-4 w-4" />} CSV
          </Button>
          <Button variant="outline" size="sm" disabled={exporting !== null || !total} onClick={() => exportAs('xlsx')}>
            {exporting === 'xlsx' ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <FileSpreadsheet className="mr-1 h-4 w-4" />} Excel
          </Button>
        </div>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button size="icon" variant="ghost" aria-label="Refresh" onClick={() => { void log.refetch(); }}><RefreshCw className="h-4 w-4" /></Button>
          </TooltipTrigger>
          <TooltipContent>Refresh</TooltipContent>
        </Tooltip>
      </div>

      {log.isError && <p className="text-sm text-destructive">{errorMessage(log.error)}</p>}
      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>When</TableHead><TableHead>Request</TableHead><TableHead>Document</TableHead><TableHead>Customer</TableHead>
              <TableHead>Result</TableHead><TableHead>Message</TableHead><TableHead>By</TableHead><TableHead className="text-right">Time</TableHead><TableHead className="w-12" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {log.isLoading && <TableRow><TableCell colSpan={9} className="py-8 text-center"><Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" /></TableCell></TableRow>}
            {log.data && log.data.data.length === 0 && <TableRow><TableCell colSpan={9} className="py-8 text-center text-muted-foreground">No exchange matches.</TableCell></TableRow>}
            {log.data?.data.map((a) => (
              <TableRow key={a.id} className="erp-table-row cursor-pointer" onClick={() => setOpen(a.id)}>
                <TableCell className="whitespace-nowrap text-xs">{new Date(a.created_at).toLocaleString()}</TableCell>
                <TableCell className="text-xs">{eimsActionLabel(a.action)}{a.endpoint && <span className="block text-muted-foreground">{a.endpoint}</span>}</TableCell>
                <TableCell className="text-xs">
                  {a.document_type && <Badge variant="outline" className="mb-0.5 font-normal">{DOC_LABELS[a.document_type] ?? a.document_type}</Badge>}
                  <span className="block">
                    {a.invoice_id && a.document_type !== 'RCT'
                      ? <Link className="text-primary hover:underline" to={`/invoicing/invoices/${a.invoice_id}`} onClick={(e) => e.stopPropagation()}>{a.invoice_name ?? 'Draft'}</Link>
                      : a.payment_name ?? a.document_name ?? '—'}
                  </span>
                  {a.document_type === 'RCT' && a.invoice_name && <span className="block text-muted-foreground">for {a.invoice_name}</span>}
                </TableCell>
                <TableCell className="text-xs">{a.buyer_name ?? '—'}{a.buyer_tin && <span className="block text-muted-foreground">TIN {a.buyer_tin}</span>}</TableCell>
                <TableCell>{resultBadge(a)}</TableCell>
                <TableCell className="max-w-xs truncate text-xs" title={a.message ?? ''}>{a.message}</TableCell>
                <TableCell className="text-xs">{a.user_name ?? 'System'}</TableCell>
                <TableCell className="text-right text-xs tabular-nums">{a.duration_ms !== null ? `${a.duration_ms} ms` : ''}</TableCell>
                <TableCell>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button size="icon" variant="ghost" aria-label="Show the payloads" onClick={(e) => { e.stopPropagation(); setOpen(a.id); }}><Eye className="h-4 w-4" /></Button>
                    </TooltipTrigger>
                    <TooltipContent>Show the payloads</TooltipContent>
                  </Tooltip>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="flex items-center justify-end gap-2 text-sm text-muted-foreground">
        <span>{total} exchange{total === 1 ? '' : 's'} · page {f.page} of {pages}</span>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button size="icon" variant="outline" aria-label="Previous page" disabled={(f.page ?? 1) <= 1} onClick={() => set({ page: (f.page ?? 1) - 1 })}><ChevronLeft className="h-4 w-4" /></Button>
          </TooltipTrigger>
          <TooltipContent>Previous page</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button size="icon" variant="outline" aria-label="Next page" disabled={(f.page ?? 1) >= pages} onClick={() => set({ page: (f.page ?? 1) + 1 })}><ChevronRight className="h-4 w-4" /></Button>
          </TooltipTrigger>
          <TooltipContent>Next page</TooltipContent>
        </Tooltip>
      </div>

      <LogEntryDialog id={open} onClose={() => setOpen(null)} />
    </div>
  );
}

function Json({ value, label }: { value: unknown; label: string }) {
  const text = value === null || value === undefined ? '' : JSON.stringify(value, null, 2);
  if (!text) return <p className="py-6 text-center text-sm text-muted-foreground">No {label.toLowerCase()} was stored for this exchange.</p>;
  return (
    <div className="relative">
      <Button size="sm" variant="outline" className="absolute right-2 top-2" onClick={() => navigator.clipboard?.writeText(text).then(() => toast.success('Copied'))}>
        <Copy className="mr-1 h-3 w-3" /> Copy
      </Button>
      <pre className="max-h-[55vh] overflow-auto rounded-md bg-muted p-3 text-xs">{text}</pre>
    </div>
  );
}

function LogEntryDialog({ id, onClose }: { id: string | null; onClose: () => void }) {
  const e = useEimsLogEntry(id);
  const a = e.data;
  return (
    <Dialog open={!!id} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>{a ? eimsActionLabel(a.action) : 'Exchange'}</DialogTitle>
          <DialogDescription>{a ? `${new Date(a.created_at).toLocaleString()}${a.endpoint ? ` · ${a.endpoint}` : ''}${a.duration_ms !== null ? ` · ${a.duration_ms} ms` : ''}` : ''}</DialogDescription>
        </DialogHeader>
        {e.isLoading && <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" />}
        {e.isError && <p className="text-sm text-destructive">{errorMessage(e.error)}</p>}
        {a && (
          <div className="space-y-3">
            <div className="grid gap-2 text-sm sm:grid-cols-3">
              <div><p className="text-xs text-muted-foreground">Result</p>{resultBadge(a)} {a.mor_status && <span className="text-xs">MoR status {a.mor_status}</span>}</div>
              <div><p className="text-xs text-muted-foreground">{a.document_type ? DOC_LABELS[a.document_type] ?? a.document_type : 'Document'}</p>{(a.document_type === 'RCT' ? a.payment_name : a.invoice_name) ?? a.payment_name ?? a.document_name ?? '—'}{a.irn && <span className="block break-all text-xs text-muted-foreground">IRN {a.irn}</span>}{a.rrn && <span className="block text-xs text-muted-foreground">RRN {a.rrn}</span>}</div>
              <div><p className="text-xs text-muted-foreground">Customer</p>{a.customer_name ?? '—'}</div>
              {a.message && <div className="sm:col-span-3"><p className="text-xs text-muted-foreground">Message</p><p className="text-sm">{a.message}</p></div>}
            </div>
            <Tabs defaultValue="request">
              <TabsList>
                <TabsTrigger value="request">Sent to MoR</TabsTrigger>
                <TabsTrigger value="response">Received from MoR</TabsTrigger>
              </TabsList>
              <TabsContent value="request"><Json value={a.request} label="Request" /></TabsContent>
              <TabsContent value="response"><Json value={a.response} label="Response" /></TabsContent>
            </Tabs>
            <p className="text-xs text-muted-foreground">Signatures, tokens, keys and passwords are removed before the payloads are stored.</p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
