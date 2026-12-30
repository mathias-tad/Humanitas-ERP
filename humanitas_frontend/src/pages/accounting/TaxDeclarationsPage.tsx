import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Download, FileCheck, Loader2, RotateCcw, Save, Scale, Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useAuth } from '@/context/AuthContext';
import { formatEtb } from '@/hooks/useAccounting';
import {
  downloadTaxCsv, shiftTaxMonth, taxPeriod, useTaxDeclarationMutations, useTaxDeclarations, useTaxDocuments,
  useVatReturn, useWithholdingReturn, useTotReturn, useExciseReturn, useProfitTaxReturn,
  type Declaration, type DeclarationKind, type ReturnLine, type VatAdjustments,
} from '@/hooks/useTaxDeclarations';
import { useCalendarPreference } from '@/lib/calendarPreference';
import { monthOf, todayIso } from '@/lib/dualCalendar';
import { errorMessage } from '@/lib/errors';

const money = (v: number | null | undefined) => (v === null || v === undefined ? '' : formatEtb(v, false));

/** Last month: returns are filed for the month that has ended. */
function lastMonth(cal: ReturnType<typeof useCalendarPreference>) {
  const m = monthOf(cal, todayIso());
  return shiftTaxMonth(m.year, Math.min(m.month, 12), -1);
}

/**
 * Tax declarations (/accounting/tax-declarations): the monthly VAT return and withholding
 * declaration for MoR, computed from posted documents, with every line opening its documents,
 * the check against the ledger, drafts with customs imports, filing (frozen, with the MoR
 * reference and the VAT settlement entry) and the filed history.
 */
export default function TaxDeclarationsPage() {
  const cal = useCalendarPreference();
  const { hasPermission } = useAuth();
  const canManage = hasPermission('manage_tax_declarations');
  const canFile = hasPermission('file_tax_declarations');
  const canExport = hasPermission('export_accounting_reports');
  const [params, setParams] = useSearchParams();
  const [month, setMonth] = useState(() => lastMonth(cal));
  const [tab, setTab] = useState<DeclarationKind | 'history'>(() => (params.get('tab') as DeclarationKind) || 'vat');
  useEffect(() => { setMonth(lastMonth(cal)); }, [cal]);
  // A period picked from the history (or a link) wins over the calendar month.
  const [fixed, setFixed] = useState<{ from: string; to: string; label: string } | null>(() => {
    const f = params.get('from'), t = params.get('to');
    return f && t ? { from: f, to: t, label: params.get('label') ?? `${f} – ${t}` } : null;
  });
  const period = useMemo(() => fixed ? { ...fixed, other: `${fixed.from} – ${fixed.to}` } : taxPeriod(cal, month.year, month.month), [fixed, cal, month]);
  const step = (d: number) => { setFixed(null); setParams({}, { replace: true }); setMonth((m) => shiftTaxMonth(m.year, m.month, d)); };

  const kind: DeclarationKind = tab !== 'history' ? tab : 'vat';
  const vat = useVatReturn({ from: period.from, to: period.to });
  const wht = useWithholdingReturn({ from: period.from, to: period.to }, tab === 'withholding');
  const tot = useTotReturn({ from: period.from, to: period.to }, tab === 'tot');
  const exc = useExciseReturn({ from: period.from, to: period.to }, tab === 'excise');
  const pt = useProfitTaxReturn({ from: period.from, to: period.to }, tab === 'profit_tax');
  const view = kind === 'withholding' ? wht.data : kind === 'tot' ? tot.data : kind === 'excise' ? exc.data : kind === 'profit_tax' ? pt.data : vat.data;
  const declaration = view?.declaration ?? null;
  const filed = !!view?.filed;
  const m = useTaxDeclarationMutations();
  const [adj, setAdj] = useState<VatAdjustments>({});
  const [bf, setBf] = useState<string>('');
  useEffect(() => { setAdj(vat.data?.adjustments ?? {}); setBf(''); }, [vat.data?.adjustments, period.from]);
  const [fileOpen, setFileOpen] = useState(false);
  const [docs, setDocs] = useState<ReturnLine | null>(null);
  const dirty = JSON.stringify(adj) !== JSON.stringify(vat.data?.adjustments ?? {}) || bf !== '';

  const save = async () => {
    try {
      await m.save.mutateAsync({
        kind, period_from: period.from, period_to: period.to, period_label: period.label,
        ...(kind === 'vat' ? { adjustments: adj, credit_brought_forward: bf === '' ? undefined : Number(bf) } : {}),
      });
      setBf('');
      toast.success('Draft saved');
    } catch (e) { toast.error(errorMessage(e)); }
  };
  const reopen = async () => {
    if (!declaration) return;
    try { await m.reopen.mutateAsync(declaration.id); toast.success('Back to draft'); } catch (e) { toast.error(errorMessage(e)); }
  };
  const remove = async () => {
    if (!declaration) return;
    try { await m.remove.mutateAsync(declaration.id); toast.success('Draft deleted'); } catch (e) { toast.error(errorMessage(e)); }
  };
  const exportCsv = (annex?: 'purchases') => downloadTaxCsv({ kind, from: period.from, to: period.to, annex }).catch((e) => toast.error(errorMessage(e)));

  return (
    <div className="space-y-5 p-6">
      <PageHeader
        title="Tax Declarations"
        description="The monthly VAT return and withholding declaration for the Ministry of Revenues, from your posted documents."
        actions={tab !== 'history' && (
          <div className="flex flex-wrap gap-2">
            {canExport && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild><Button variant="outline"><Download className="mr-1.5 h-4 w-4" /> Export</Button></DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => exportCsv()}>{kind === 'vat' ? 'VAT return (CSV)' : 'Certificates (CSV)'}</DropdownMenuItem>
                  {kind === 'vat' && <DropdownMenuItem onClick={() => exportCsv('purchases')}>Purchase list with supplier TINs (CSV)</DropdownMenuItem>}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {!filed && declaration && canManage && <Button variant="outline" onClick={remove} disabled={m.remove.isPending}><Trash2 className="mr-1.5 h-4 w-4" /> Delete draft</Button>}
            {!filed && canManage && <Button variant="outline" onClick={save} disabled={m.save.isPending || !view}>{m.save.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Save className="mr-1.5 h-4 w-4" />} Save draft</Button>}
            {!filed && canFile && <Button onClick={() => setFileOpen(true)} disabled={!declaration || dirty} title={!declaration ? 'Save the draft first' : dirty ? 'Save your changes first' : undefined}><FileCheck className="mr-1.5 h-4 w-4" /> File</Button>}
            {filed && canFile && <Button variant="outline" onClick={reopen} disabled={m.reopen.isPending}><RotateCcw className="mr-1.5 h-4 w-4" /> Back to draft</Button>}
          </div>
        )}
      />

      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList>
            <TabsTrigger value="vat">VAT return</TabsTrigger>
            <TabsTrigger value="withholding">Withholding</TabsTrigger>
            <TabsTrigger value="tot">TOT</TabsTrigger>
            <TabsTrigger value="excise">Excise</TabsTrigger>
            <TabsTrigger value="profit_tax">Profit tax</TabsTrigger>
            <TabsTrigger value="history">History</TabsTrigger>
          </TabsList>
          {tab !== 'history' && (
            <div className="flex items-center gap-1 rounded-lg border bg-card px-1 py-1">
              <Tooltip><TooltipTrigger asChild><Button variant="ghost" size="icon" aria-label="Previous month" onClick={() => step(-1)}><ChevronLeft className="h-4 w-4" /></Button></TooltipTrigger><TooltipContent>Previous month</TooltipContent></Tooltip>
              <div className="min-w-44 px-2 text-center">
                <div className="text-sm font-semibold">{period.label}</div>
                <div className="text-xs text-muted-foreground">{period.other}</div>
              </div>
              <Tooltip><TooltipTrigger asChild><Button variant="ghost" size="icon" aria-label="Next month" onClick={() => step(1)}><ChevronRight className="h-4 w-4" /></Button></TooltipTrigger><TooltipContent>Next month</TooltipContent></Tooltip>
            </div>
          )}
        </div>

        {tab !== 'history' && view && <StatusLine company={view.company_name} declaration={declaration} filed={filed} />}
        {tab !== 'history' && view && view.warnings.length > 0 && !filed && (
          <div className="mt-3 space-y-2">
            {view.warnings.map((w) => (
              <div key={w} className="flex items-start gap-2 rounded-md border border-warning bg-warning-surface px-3 py-2 text-sm text-warning-foreground">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{w}</span>
              </div>
            ))}
          </div>
        )}

        <TabsContent value="vat" className="space-y-4 pt-3">
          {vat.isLoading && <Loading />}
          {vat.error && <ErrorBox error={vat.error} />}
          {vat.data && (
            <>
              <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                <Kpi label="Output VAT" value={formatEtb(vat.data.totals.output_vat)} />
                <Kpi label="Input VAT claimed" value={formatEtb(vat.data.totals.input_vat)} />
                <Kpi label="Credits (withheld, brought forward)" value={formatEtb(vat.data.totals.credits)} />
                {vat.data.totals.payable > 0
                  ? <Kpi label="VAT payable" value={formatEtb(vat.data.totals.payable)} tone="primary" />
                  : <Kpi label="Credit carried forward" value={formatEtb(vat.data.totals.credit_carried_forward)} tone="success" />}
              </div>
              <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
                <div className="space-y-4">
                  <ReturnSection title="Sales and output VAT" lines={vat.data.output} onOpen={setDocs} />
                  <ReturnSection title="Purchases and input VAT" lines={vat.data.input} onOpen={setDocs} />
                  <ReturnSection title="Credits" lines={vat.data.credits} onOpen={setDocs}
                    note={vat.data.credit_brought_forward_from ? `Brought forward from ${vat.data.credit_brought_forward_from.label}` : undefined} />
                  {vat.data.turnover.length > 0 && <ReturnSection title="Turnover tax (separate return)" lines={vat.data.turnover} onOpen={setDocs} />}
                </div>
                <div className="space-y-4">
                  {!filed && canManage && (
                    <div className="rounded-lg border bg-card p-4">
                      <div className="mb-1 font-semibold">Adjustments</div>
                      <p className="mb-3 text-xs text-muted-foreground">Imports come from the customs declarations of the month, not from bills.</p>
                      <div className="grid grid-cols-2 gap-3">
                        <MoneyField id="import_base" label="Imports, value" value={adj.import_base} onChange={(v) => setAdj({ ...adj, import_base: v })} />
                        <MoneyField id="import_vat" label="Imports, VAT paid" value={adj.import_vat} onChange={(v) => setAdj({ ...adj, import_vat: v })} />
                        <MoneyField id="other_output_vat" label="Other output VAT" value={adj.other_output_vat} onChange={(v) => setAdj({ ...adj, other_output_vat: v })} signed />
                        <MoneyField id="other_input_vat" label="Other input VAT" value={adj.other_input_vat} onChange={(v) => setAdj({ ...adj, other_input_vat: v })} signed />
                        {!vat.data.credit_brought_forward_from && (
                          <div className="col-span-2 space-y-1">
                            <Label htmlFor="bf">Credit from the last return filed elsewhere</Label>
                            <Input id="bf" inputMode="decimal" placeholder={money(vat.data.credits.find((c) => c.key === 'credit_brought_forward')?.tax ?? 0)} value={bf} onChange={(e) => setBf(e.target.value.replace(/[^0-9.]/g, ''))} />
                            <p className="text-xs text-muted-foreground">Only for your first return here; later returns bring the credit forward by themselves.</p>
                          </div>
                        )}
                      </div>
                      {dirty && <p className="mt-3 text-xs text-muted-foreground">Save the draft to see the result with your changes.</p>}
                    </div>
                  )}
                  {vat.data.ledger_check && (
                    <div className="rounded-lg border bg-card p-4">
                      <div className="mb-2 flex items-center gap-2 font-semibold"><Scale className="h-4 w-4" /> Check against the ledger</div>
                      <div className="divide-y">
                        {vat.data.ledger_check.map((c) => (
                          <div key={c.key} className="py-2">
                            <div className="text-xs font-medium">{c.label}</div>
                            <div className="mt-1 grid grid-cols-2 gap-2 text-xs tabular-nums">
                              <div><span className="text-muted-foreground">Documents </span>{money(c.documents)}</div>
                              <div className={`text-right ${c.difference !== 0 ? 'font-semibold text-destructive' : ''}`}><span className="font-normal text-muted-foreground">Ledger </span>{money(c.ledger)}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                      {vat.data.ledger_check.every((c) => c.difference === 0)
                        ? <p className="mt-2 flex items-center gap-1.5 text-xs text-success-foreground"><CheckCircle2 className="h-3.5 w-3.5" /> The ledger agrees with the documents.</p>
                        : <p className="mt-2 text-xs text-destructive">Differences: post pending documents or check entries typed on the VAT accounts.</p>}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </TabsContent>

        <TabsContent value="withholding" className="space-y-4 pt-3">
          {wht.isLoading && <Loading />}
          {wht.error && <ErrorBox error={wht.error} />}
          {wht.data && (
            <>
              <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                <Kpi label="Certificates" value={String(wht.data.totals.count)} />
                <Kpi label="Value withheld on" value={formatEtb(wht.data.totals.base)} />
                <Kpi label="Withheld on certificates" value={formatEtb(wht.data.totals.withheld)} />
                <Kpi label="Withholding to pay" value={formatEtb(wht.data.totals.payable)} tone="primary" />
              </div>
              <div className="rounded-lg border bg-card">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Certificate</TableHead><TableHead>Date</TableHead><TableHead>Vendor</TableHead><TableHead>TIN</TableHead><TableHead>Type</TableHead>
                      <TableHead className="text-right">Value</TableHead><TableHead className="text-right">Withheld</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {wht.data.certificates.length === 0 && <TableRow><TableCell colSpan={7} className="py-8 text-center text-muted-foreground">No certificates this month.</TableCell></TableRow>}
                    {wht.data.certificates.map((c) => (
                      <TableRow key={c.id}>
                        <TableCell><Link className="font-medium text-primary hover:underline" to={`/invoicing/withholding-certificates/${c.id}`}>{c.certificate_number ?? '—'}</Link></TableCell>
                        <TableCell className="tabular-nums">{c.certificate_date}</TableCell>
                        <TableCell>{c.vendor_name}</TableCell>
                        <TableCell className={c.vendor_tin ? 'tabular-nums' : 'text-destructive'}>{c.vendor_tin ?? 'missing'}</TableCell>
                        <TableCell className="capitalize">{c.withhold_type ?? ''}{c.withhold_rate ? ` · ${Number(c.withhold_rate)}%` : ''}</TableCell>
                        <TableCell className="text-right tabular-nums">{money(c.pre_tax_amount)}</TableCell>
                        <TableCell className="text-right tabular-nums font-medium">{money(c.withholding_amount)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              {wht.data.bills_without_certificate.length > 0 && (
                <BillList title="Withheld without a certificate" rows={wht.data.bills_without_certificate.map((b) => ({ ...b, amount: b.amount_withholding }))} amountLabel="Withheld" />
              )}
              {wht.data.bills_to_check.length > 0 && (
                <BillList title="Over the threshold, nothing withheld" rows={wht.data.bills_to_check.map((b) => ({ ...b, amount: b.goods_base + b.services_base }))} amountLabel="Value" />
              )}
            </>
          )}
        </TabsContent>

        <TabsContent value="tot" className="space-y-4 pt-3">
          {tot.isLoading && <Loading />}
          {tot.error && <ErrorBox error={tot.error} />}
          {tot.data && (
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
              <Kpi label="Gross revenue" value={formatEtb(tot.data.totals.gross_revenue)} />
              <Kpi label={`Rate (${tot.data.totals.rate}%)`} value={`${tot.data.totals.rate}%`} />
              <Kpi label="TOT payable" value={formatEtb(tot.data.totals.payable)} tone="primary" />
            </div>
          )}
        </TabsContent>

        <TabsContent value="excise" className="space-y-4 pt-3">
          {exc.isLoading && <Loading />}
          {exc.error && <ErrorBox error={exc.error} />}
          {exc.data && (
            <>
              <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
                <Kpi label="Excise base" value={formatEtb(exc.data.totals.excise_base)} />
                <Kpi label="Total excise" value={formatEtb(exc.data.totals.excise_amount)} />
                <Kpi label="Excise payable" value={formatEtb(exc.data.totals.payable)} tone="primary" />
              </div>
              {exc.data.lines.length > 0 && (
                <div className="rounded-lg border bg-card">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Rate</TableHead><TableHead className="text-right">Base</TableHead>
                        <TableHead className="text-right">Excise</TableHead><TableHead className="text-right">Documents</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {exc.data.lines.map((l, i) => (
                        <TableRow key={i}>
                          <TableCell>{Number(l.excise_rate)}%</TableCell>
                          <TableCell className="text-right tabular-nums">{money(l.base)}</TableCell>
                          <TableCell className="text-right tabular-nums">{money(l.excise_amount)}</TableCell>
                          <TableCell className="text-right tabular-nums">{l.documents}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </>
          )}
        </TabsContent>

        <TabsContent value="profit_tax" className="space-y-4 pt-3">
          {pt.isLoading && <Loading />}
          {pt.error && <ErrorBox error={pt.error} />}
          {pt.data && (
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
              <Kpi label="Revenue" value={formatEtb(pt.data.totals.revenue)} />
              <Kpi label="Expenses" value={formatEtb(pt.data.totals.expenses)} />
              <Kpi label="Taxable profit" value={formatEtb(pt.data.totals.taxable_profit)} />
              <Kpi label={`Rate (${pt.data.totals.rate}%)`} value={`${pt.data.totals.rate}%`} />
              <Kpi label="Profit tax payable" value={formatEtb(pt.data.totals.payable)} tone="primary" />
            </div>
          )}
        </TabsContent>

        <TabsContent value="history" className="pt-3">
          <History onOpen={(d) => {
            setFixed({ from: d.period_from, to: d.period_to, label: d.period_label ?? `${d.period_from} – ${d.period_to}` });
            setTab(d.kind);
          }} />
        </TabsContent>
      </Tabs>

      {fileOpen && declaration && (
        <FileDialog kind={kind} declaration={declaration}
          payable={kind === 'vat' ? vat.data?.totals.payable ?? 0 : kind === 'withholding' ? wht.data?.totals.payable ?? 0 : kind === 'tot' ? tot.data?.totals.payable ?? 0 : kind === 'excise' ? exc.data?.totals.payable ?? 0 : pt.data?.totals.payable ?? 0}
          credit={kind === 'vat' ? vat.data?.totals.credit_carried_forward ?? 0 : 0} onClose={() => setFileOpen(false)} />
      )}
      {docs && <DocumentsDialog line={docs} from={period.from} to={period.to} onClose={() => setDocs(null)} />}
    </div>
  );
}

function StatusLine({ company, declaration, filed }: { company: string | null; declaration: Declaration | null; filed: boolean }) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
      {company && <span className="font-medium text-foreground">{company}</span>}
      {filed && declaration
        ? <>
          <Badge variant="success-surface">Filed {declaration.filed_at ? new Date(declaration.filed_at).toLocaleDateString() : ''}</Badge>
          {declaration.reference && <span>MoR reference {declaration.reference}</span>}
          {declaration.settlement_entry_id && <Link className="text-primary hover:underline" to={`/accounting/entries/${declaration.settlement_entry_id}`}>Settlement {declaration.settlement_entry_name}</Link>}
        </>
        : declaration ? <Badge variant="info-surface">Draft saved</Badge> : <Badge variant="outline">Not saved yet</Badge>}
    </div>
  );
}

function ReturnSection({ title, lines, onOpen, note }: { title: string; lines: ReturnLine[]; onOpen: (l: ReturnLine) => void; note?: string }) {
  return (
    <div className="rounded-lg border bg-card">
      <div className="flex items-center justify-between border-b px-4 py-2.5">
        <div className="font-semibold">{title}</div>
        {note && <div className="text-xs text-muted-foreground">{note}</div>}
      </div>
      <Table>
        <TableHeader>
          <TableRow><TableHead>Line</TableHead><TableHead className="text-right">Value before VAT</TableHead><TableHead className="text-right">VAT</TableHead><TableHead className="w-24 text-right">Documents</TableHead></TableRow>
        </TableHeader>
        <TableBody>
          {lines.map((l) => {
            const openable = (!l.manual && (l.documents ?? 0) > 0) || (l.key === 'vat_withheld_by_customers' && (l.tax ?? 0) !== 0);
            return (
              <TableRow key={l.key} className={openable ? 'cursor-pointer hover:bg-muted/50' : ''} onClick={openable ? () => onOpen(l) : undefined}
                tabIndex={openable ? 0 : undefined} onKeyDown={openable ? (e) => { if (e.key === 'Enter') onOpen(l); } : undefined}>
                <TableCell>{l.label}{l.manual && <span className="ml-2 text-xs text-muted-foreground">typed in</span>}</TableCell>
                <TableCell className="text-right tabular-nums">{money(l.base)}</TableCell>
                <TableCell className="text-right tabular-nums font-medium">{money(l.tax)}</TableCell>
                <TableCell className="text-right tabular-nums">{openable ? <span className="text-primary">{l.documents ?? 'Open'}</span> : <span className="text-muted-foreground">{l.documents ?? ''}</span>}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

function MoneyField({ id, label, value, onChange, signed }: { id: string; label: string; value: number | null | undefined; onChange: (v: number | null) => void; signed?: boolean }) {
  const [text, setText] = useState(value === null || value === undefined ? '' : String(value));
  useEffect(() => { setText(value === null || value === undefined ? '' : String(value)); }, [value]);
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} inputMode="decimal" value={text} onChange={(e) => {
        const t = e.target.value.replace(signed ? /[^0-9.-]/g : /[^0-9.]/g, '');
        setText(t);
        const n = Number(t);
        onChange(t === '' || t === '-' || !Number.isFinite(n) ? null : Math.round(n * 100) / 100);
      }} />
    </div>
  );
}

function BillList({ title, rows, amountLabel }: { title: string; rows: { id: string; name: string; bill_date: string; vendor_name: string | null; amount: number }[]; amountLabel: string }) {
  return (
    <div className="rounded-lg border border-warning bg-card">
      <div className="border-b px-4 py-2.5 font-semibold">{title}</div>
      <Table>
        <TableHeader><TableRow><TableHead>Bill</TableHead><TableHead>Date</TableHead><TableHead>Vendor</TableHead><TableHead className="text-right">{amountLabel}</TableHead></TableRow></TableHeader>
        <TableBody>
          {rows.map((b) => (
            <TableRow key={b.id}>
              <TableCell><Link className="font-medium text-primary hover:underline" to={`/invoicing/bills/${b.id}`}>{b.name}</Link></TableCell>
              <TableCell className="tabular-nums">{b.bill_date}</TableCell>
              <TableCell>{b.vendor_name}</TableCell>
              <TableCell className="text-right tabular-nums">{money(b.amount)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function History({ onOpen }: { onOpen: (d: Declaration) => void }) {
  const list = useTaxDeclarations();
  if (list.isLoading) return <Loading />;
  if (list.error) return <ErrorBox error={list.error} />;
  return (
    <div className="rounded-lg border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Period</TableHead><TableHead>Return</TableHead><TableHead>State</TableHead><TableHead className="text-right">Payable</TableHead>
            <TableHead className="text-right">Credit carried</TableHead><TableHead>MoR reference</TableHead><TableHead>Settlement</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {(list.data ?? []).length === 0 && <TableRow><TableCell colSpan={7} className="py-8 text-center text-muted-foreground">No returns saved yet.</TableCell></TableRow>}
          {(list.data ?? []).map((d) => (
            <TableRow key={d.id} className="cursor-pointer hover:bg-muted/50" onClick={() => onOpen(d)} tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') onOpen(d); }}>
              <TableCell className="font-medium">{d.period_label ?? `${d.period_from} – ${d.period_to}`}<div className="text-xs text-muted-foreground tabular-nums">{d.period_from} – {d.period_to}</div></TableCell>
              <TableCell>{{ vat: 'VAT', withholding: 'Withholding', tot: 'TOT', excise: 'Excise', profit_tax: 'Profit tax' }[d.kind]}</TableCell>
              <TableCell>{d.state === 'filed' ? <Badge variant="success-surface">Filed</Badge> : <Badge variant="info-surface">Draft</Badge>}</TableCell>
              <TableCell className="text-right tabular-nums">{money(d.amount_payable)}</TableCell>
              <TableCell className="text-right tabular-nums">{d.kind === 'vat' ? money(d.credit_carried_forward) : ''}</TableCell>
              <TableCell>{d.reference ?? ''}</TableCell>
              <TableCell>{d.settlement_entry_name ?? ''}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function FileDialog({ kind, declaration, payable, credit, onClose }: { kind: DeclarationKind; declaration: Declaration; payable: number; credit: number; onClose: () => void }) {
  const m = useTaxDeclarationMutations();
  const [reference, setReference] = useState(declaration.reference ?? '');
  const [settle, setSettle] = useState(true);
  const run = async () => {
    try {
      await m.file.mutateAsync({ id: declaration.id, reference: reference.trim() || undefined, settle: kind === 'vat' ? settle : undefined });
      toast.success('Return filed');
      onClose();
    } catch (e) { toast.error(errorMessage(e)); }
  };
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>File the {kind === 'vat' ? 'VAT return' : 'withholding declaration'}</DialogTitle>
          <DialogDescription>
            The figures are computed once more and frozen. {payable > 0 ? `To pay: ${formatEtb(payable)}.` : credit > 0 ? `Credit carried to next month: ${formatEtb(credit)}.` : ''}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1">
            <Label htmlFor="mor-ref">MoR reference</Label>
            <Input id="mor-ref" placeholder="Acknowledgement or receipt number" value={reference} onChange={(e) => setReference(e.target.value)} maxLength={120} />
          </div>
          {kind === 'vat' && (
            <label className="flex items-start gap-2 text-sm">
              <Checkbox checked={settle} onCheckedChange={(v) => setSettle(v === true)} className="mt-0.5" />
              <span>Post the settlement entry: input VAT and VAT withheld by customers are cleared against VAT payable, leaving what you declared.</span>
            </label>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={run} disabled={m.file.isPending}>{m.file.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />} File</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DocumentsDialog({ line, from, to, onClose }: { line: ReturnLine; from: string; to: string; onClose: () => void }) {
  const q = useTaxDocuments({ key: line.key, from, to });
  const total = (q.data ?? []).reduce((s, d) => s + d.tax, 0);
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{line.label}</DialogTitle>
          <DialogDescription>{from} – {to}</DialogDescription>
        </DialogHeader>
        {q.isLoading && <Loading />}
        {q.error && <ErrorBox error={q.error} />}
        {q.data && (
          <div className="max-h-[60vh] overflow-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow><TableHead>Document</TableHead><TableHead>Date</TableHead><TableHead>Partner</TableHead><TableHead>TIN</TableHead><TableHead className="text-right">Value</TableHead><TableHead className="text-right">VAT</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {q.data.map((d) => (
                  <TableRow key={d.id}>
                    <TableCell>
                      <Link className="font-medium text-primary hover:underline" to={d.model === 'invoice' ? `/invoicing/invoices/${d.id}` : `/invoicing/bills/${d.id}`}>{d.name}</Link>
                      {d.vendor_invoice && <div className="text-xs text-muted-foreground">{d.vendor_invoice}</div>}
                    </TableCell>
                    <TableCell className="tabular-nums">{d.date}</TableCell>
                    <TableCell>{d.partner_name}</TableCell>
                    <TableCell className="tabular-nums">{d.partner_tin ?? ''}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(d.base)}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(d.tax)}</TableCell>
                  </TableRow>
                ))}
                <TableRow>
                  <TableCell colSpan={5} className="text-right font-semibold">{q.data.length} document(s)</TableCell>
                  <TableCell className="text-right tabular-nums font-semibold">{money(Math.round(total * 100) / 100)}</TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Kpi({ label, value, tone }: { label: string; value: string; tone?: 'primary' | 'success' }) {
  const ring = tone === 'primary' ? 'border-primary' : tone === 'success' ? 'border-success' : '';
  return (
    <div className={`rounded-lg border bg-card p-4 ${ring}`}>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`mt-1 tabular-nums ${tone ? 'text-xl font-bold' : 'text-lg font-semibold'}`}>{value}</div>
    </div>
  );
}

function Loading() {
  return <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>;
}

function ErrorBox({ error }: { error: unknown }) {
  return <div className="rounded-md border border-destructive bg-destructive-surface px-3 py-2 text-sm text-destructive">{errorMessage(error)}</div>;
}
