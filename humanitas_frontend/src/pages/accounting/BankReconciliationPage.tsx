import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Landmark, Loader2, Plus, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DateInput } from '@/components/ui/date-input';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { formatEtb } from '@/hooks/useAccounting';
import { useBankJournals, useBankReport, useBankStatements, useCreateBankStatement, type BankJournal } from '@/hooks/useBankReconciliation';

const todayIso = () => new Date().toISOString().slice(0, 10);

/**
 * Bank reconciliation (/accounting/bank): bank and cash journals with their book balance and what
 * waits, their statements, and the reconciliation report (book vs bank, outstanding payments).
 */
export default function BankReconciliationPage() {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const canReconcile = hasPermission('reconcile_bank_statements');
  const journals = useBankJournals();
  const [journalId, setJournalId] = useState<string | null>(null);
  const current: BankJournal | undefined = journals.data?.find((j) => j.id === journalId) ?? journals.data?.[0];
  const statements = useBankStatements({ journal_id: current?.id });
  const [asOf, setAsOf] = useState(todayIso);
  const report = useBankReport(current?.id ?? null, asOf);
  const create = useCreateBankStatement();
  const [newOpen, setNewOpen] = useState(false);
  const [form, setForm] = useState({ date: todayIso(), name: '', balance_end: '' });

  const createStatement = async () => {
    if (!current) return;
    try {
      const s = await create.mutateAsync({
        journal_id: current.id,
        date: form.date,
        name: form.name || undefined,
        balance_end: form.balance_end === '' ? undefined : Number(form.balance_end),
      });
      setNewOpen(false);
      navigate(`/accounting/bank/statements/${s.id}`);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <div className="space-y-5 p-6">
      <PageHeader
        title="Bank Reconciliation"
        description="Match what the bank shows with what the books say: import the bank's statement, match its lines with payments, post bank fees, confirm."
      />

      {journals.isLoading ? (
        <div className="flex justify-center p-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
      ) : !journals.data?.length ? (
        <p className="text-sm text-muted-foreground">No bank or cash journal yet. Set up Accounting first (Accounting -&gt; Settings).</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {journals.data.map((j) => {
            const active = j.id === current?.id;
            return (
              <button
                key={j.id}
                onClick={() => setJournalId(j.id)}
                className={`rounded-lg border p-4 text-left transition-all ${active ? 'border-primary bg-accent shadow-sm' : 'bg-card hover:border-primary/50'}`}
              >
                <div className="flex items-center gap-2">
                  {j.journal_type === 'bank' ? <Landmark className="h-4 w-4 text-primary" /> : <Wallet className="h-4 w-4 text-primary" />}
                  <span className="font-semibold">{j.name}</span>
                  <span className="text-xs text-muted-foreground">{j.code} · {j.account_code}</span>
                </div>
                <div className="mt-2 text-xs text-muted-foreground">In the books</div>
                <div className="text-lg font-bold tabular-nums">{formatEtb(j.book_balance)}</div>
                <div className="mt-1 flex items-center justify-between text-xs text-muted-foreground">
                  <span>{j.last_statement_date ? `Bank ${formatEtb(j.last_statement_balance)} on ${j.last_statement_date}` : 'No statement yet'}</span>
                  {j.lines_to_reconcile > 0 && <Badge variant="outline" className="border-warning text-warning-foreground">{j.lines_to_reconcile} to match</Badge>}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {current && (
        <Tabs defaultValue="statements">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <TabsList>
              <TabsTrigger value="statements">Statements</TabsTrigger>
              <TabsTrigger value="report">Reconciliation report</TabsTrigger>
            </TabsList>
            {canReconcile && (
              <Button onClick={() => { setForm({ date: todayIso(), name: '', balance_end: '' }); setNewOpen(true); }}>
                <Plus className="mr-1.5 h-4 w-4" /> New statement
              </Button>
            )}
          </div>

          <TabsContent value="statements" className="pt-2">
            <div className="rounded-lg border">
              <Table>
                <TableHeader className="erp-table-header">
                  <TableRow>
                    <TableHead>Statement</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead className="text-right">Start</TableHead>
                    <TableHead className="text-right">End</TableHead>
                    <TableHead className="text-right">Lines</TableHead>
                    <TableHead>State</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {statements.isLoading && (
                    <TableRow><TableCell colSpan={6} className="text-center"><Loader2 className="mx-auto h-4 w-4 animate-spin" /></TableCell></TableRow>
                  )}
                  {!statements.isLoading && !statements.data?.length && (
                    <TableRow><TableCell colSpan={6} className="text-center text-sm text-muted-foreground">No statements for {current.name} yet.</TableCell></TableRow>
                  )}
                  {statements.data?.map((s) => (
                    <TableRow key={s.id} className="erp-table-row cursor-pointer" onClick={() => navigate(`/accounting/bank/statements/${s.id}`)}>
                      <TableCell className="font-medium">{s.name}</TableCell>
                      <TableCell>{s.date}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatEtb(s.balance_start, false)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatEtb(s.balance_end, false)}</TableCell>
                      <TableCell className="text-right tabular-nums">{s.reconciled_count}/{s.line_count}</TableCell>
                      <TableCell>
                        {s.state === 'confirmed'
                          ? <Badge className="bg-success-surface text-success-foreground">Confirmed</Badge>
                          : <Badge variant="outline">Open</Badge>}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </TabsContent>

          <TabsContent value="report" className="space-y-3 pt-2">
            <div className="flex items-end gap-3">
              <div className="space-y-1">
                <Label htmlFor="bank-asof" className="text-xs">As of</Label>
                <DateInput id="bank-asof" value={asOf} onChange={(e) => setAsOf(e.target.value)} className="w-40" />
              </div>
            </div>
            {report.isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
            {report.isError && <p className="text-sm text-destructive">{errorMessage(report.error)}</p>}
            {report.data && (
              <>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <Figure label="Balance in the books" value={report.data.book_balance} />
                  <Figure label="− In the books, not at the bank yet" value={report.data.outstanding_total} />
                  <Figure label="+ At the bank, not in the books yet" value={report.data.unmatched_total} />
                  <Figure label={report.data.statement ? `Bank balance (${report.data.statement.name})` : 'Bank balance'} value={report.data.bank_balance} />
                </div>
                {report.data.unexplained !== null && (
                  <div
                    role={report.data.unexplained === '0.00' ? undefined : 'alert'}
                    className={`flex items-center gap-2 rounded-md border px-3 py-2 text-sm ${report.data.unexplained === '0.00' ? 'border-success bg-success-surface text-success-foreground' : 'border-warning bg-warning-surface text-warning-foreground'}`}
                  >
                    {report.data.unexplained === '0.00' ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
                    {report.data.unexplained === '0.00'
                      ? 'The books and the bank agree.'
                      : `Unexplained difference ${formatEtb(report.data.unexplained)}: an opening balance not in the books, a payment reversed after it was matched, or a missing statement.`}
                  </div>
                )}
                <div className="grid gap-4 lg:grid-cols-2">
                  <ReportList
                    title="Payments in the books, not at the bank yet"
                    rows={report.data.outstanding.map((o) => ({ key: o.id, date: o.date, text: `${o.entry_name}${o.partner_name ? ` · ${o.partner_name}` : ''}`, amount: o.amount }))}
                  />
                  <ReportList
                    title="Bank lines not matched yet"
                    rows={report.data.unmatched_lines.map((l) => ({ key: l.id, date: l.date, text: `${l.label} (${l.statement_name})`, amount: l.amount, href: `/accounting/bank/statements/${l.statement_id}` }))}
                    onOpen={(href) => navigate(href)}
                  />
                </div>
              </>
            )}
          </TabsContent>
        </Tabs>
      )}

      <Dialog open={newOpen} onOpenChange={setNewOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>New statement for {current?.name}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="st-date">Statement date</Label>
              <DateInput id="st-date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="st-name">Name</Label>
              <Input id="st-name" placeholder={`${current?.code} ${form.date.slice(0, 7)}`} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="st-end">End balance on the bank statement</Label>
              <Input id="st-end" type="number" step="0.01" placeholder="Filled from the imported lines if left empty" value={form.balance_end} onChange={(e) => setForm({ ...form, balance_end: e.target.value })} />
              <p className="text-xs text-muted-foreground">The start balance follows on from the previous statement.</p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewOpen(false)}>Cancel</Button>
            <Button onClick={createStatement} disabled={create.isPending}>
              {create.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Create
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Figure({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-bold tabular-nums">{value === null ? '—' : formatEtb(value)}</p>
    </div>
  );
}

function ReportList({ title, rows, onOpen }: { title: string; rows: { key: string; date: string; text: string; amount: string; href?: string }[]; onOpen?: (href: string) => void }) {
  return (
    <div className="rounded-lg border">
      <div className="border-b px-3 py-2 text-sm font-semibold">{title} <span className="text-muted-foreground">({rows.length})</span></div>
      <div className="max-h-80 overflow-y-auto">
        {!rows.length && <p className="p-3 text-xs text-muted-foreground">Nothing.</p>}
        {rows.map((r) => (
          <div
            key={r.key}
            className={`flex items-center justify-between gap-2 border-b px-3 py-1.5 text-sm last:border-0 ${r.href ? 'cursor-pointer hover:bg-muted' : ''}`}
            onClick={r.href && onOpen ? () => onOpen(r.href!) : undefined}
          >
            <span className="w-24 shrink-0 text-xs text-muted-foreground">{r.date}</span>
            <span className="flex-1 truncate">{r.text}</span>
            <span className="tabular-nums">{formatEtb(r.amount, false)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
