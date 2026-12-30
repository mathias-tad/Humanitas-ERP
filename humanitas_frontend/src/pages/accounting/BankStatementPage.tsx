import { useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, CheckCircle2, Link2, Loader2, Lock, LockOpen, Plus, Search, Trash2, Undo2, Upload, Wand2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DateInput } from '@/components/ui/date-input';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { formatEtb, useAccountingAccounts } from '@/hooks/useAccounting';
import {
  remainderCents, useBankCandidates, useBankStatement, useBankStatementActions, type BankCandidate, type BankStatementLine,
} from '@/hooks/useBankReconciliation';
import { useImportOfx, useImportCamt } from '@/hooks/useAccounting';

/**
 * One bank statement (/accounting/bank/statements/:id): its lines and their match with the books.
 * Import the bank's CSV, add lines by hand, match automatically, match a line with payments (and
 * post what is left as a bank fee or interest), confirm when everything is matched and balances.
 */
export default function BankStatementPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const canEdit = hasPermission('reconcile_bank_statements');
  const st = useBankStatement(id);
  const a = useBankStatementActions(id);
  const [matching, setMatching] = useState<BankStatementLine | null>(null);
  const [lineOpen, setLineOpen] = useState(false);
  const [balanceEnd, setBalanceEnd] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const importOfx = useImportOfx();
  const importCamt = useImportCamt();
  const [ofxOpen, setOfxOpen] = useState(false);
  const [camtOpen, setCamtOpen] = useState(false);
  const [importText, setImportText] = useState('');

  if (st.isLoading) return <div className="flex justify-center p-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  if (st.isError || !st.data) return <p className="p-6 text-sm text-destructive">{errorMessage(st.error)}</p>;
  const s = st.data;
  const open = s.state === 'open';
  const editable = open && canEdit;

  const run = async (fn: () => Promise<unknown>, done?: string) => {
    try {
      await fn();
      if (done) toast.success(done);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 2_000_000) return toast.error('The file is larger than 2 MB');
    const csv = await file.text();
    await run(async () => {
      const r = await a.importCsv.mutateAsync({ csv });
      toast.success(`${r.added} line(s) imported${r.duplicates ? `, ${r.duplicates} already there` : ''}`);
      if (r.errors.length) toast.warning(`${r.errors.length} row(s) not read: ${r.errors.slice(0, 3).map((e) => `row ${e.row} (${e.message})`).join('; ')}`);
    });
    if (fileRef.current) fileRef.current.value = '';
  };

  return (
    <div className="space-y-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button size="icon-sm" variant="ghost" onClick={() => navigate('/accounting/bank')} aria-label="Back to bank reconciliation">
                <ArrowLeft className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Back to bank reconciliation</TooltipContent>
          </Tooltip>
          <div>
            <h1 className="text-xl font-semibold">{s.name}</h1>
            <p className="text-xs text-muted-foreground">{s.journal_name} ({s.journal_code}) · {s.date}</p>
          </div>
          {open ? <Badge variant="outline">Open</Badge> : <Badge className="bg-success-surface text-success-foreground">Confirmed</Badge>}
        </div>
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            {open && (
              <>
                <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
                <Button variant="outline" onClick={() => fileRef.current?.click()} disabled={a.importCsv.isPending}>
                  {a.importCsv.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Upload className="mr-1.5 h-4 w-4" />} Import CSV
                </Button>
                <Button variant="outline" onClick={() => { setImportText(''); setOfxOpen(true); }} disabled={importOfx.isPending}>
                  <Upload className="mr-1.5 h-4 w-4" /> OFX
                </Button>
                <Button variant="outline" onClick={() => { setImportText(''); setCamtOpen(true); }} disabled={importCamt.isPending}>
                  <Upload className="mr-1.5 h-4 w-4" /> CAMT.053
                </Button>
                <Button variant="outline" onClick={() => setLineOpen(true)}><Plus className="mr-1.5 h-4 w-4" /> Add line</Button>
                <Button variant="outline" disabled={a.auto.isPending} onClick={() => run(async () => {
                  const r = await a.auto.mutateAsync();
                  toast.success(r.matched ? `${r.matched} line(s) matched` : 'Nothing could be matched for sure; match the rest by hand');
                })}>
                  <Wand2 className="mr-1.5 h-4 w-4" /> Match automatically
                </Button>
                <Button disabled={!!s.problem || a.confirm.isPending} title={s.problem ?? 'Confirm the statement'} onClick={() => run(() => a.confirm.mutateAsync(), 'Statement confirmed')}>
                  <Lock className="mr-1.5 h-4 w-4" /> Confirm
                </Button>
              </>
            )}
            {!open && (
              <Button variant="outline" onClick={() => run(() => a.reopen.mutateAsync(), 'Statement reopened')}>
                <LockOpen className="mr-1.5 h-4 w-4" /> Reopen
              </Button>
            )}
            {open && s.reconciled_count === 0 && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button size="icon" variant="ghost" aria-label="Delete statement"
                    onClick={() => run(async () => { await a.remove.mutateAsync(); navigate('/accounting/bank'); }, 'Statement deleted')}>
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Delete this statement (nothing is matched yet)</TooltipContent>
              </Tooltip>
            )}
          </div>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Fig label="Start balance" value={s.balance_start} />
        <Fig label="+ Lines" value={s.lines_total} />
        <Fig label="= Computed end" value={s.computed_end} />
        <div className="rounded-lg border bg-card p-3">
          <p className="text-xs text-muted-foreground">End balance (bank)</p>
          {editable ? (
            <Input
              type="number" step="0.01" className="mt-1 h-8 text-right font-bold tabular-nums" aria-label="End balance on the bank statement"
              value={balanceEnd ?? s.balance_end}
              onChange={(e) => setBalanceEnd(e.target.value)}
              onBlur={() => {
                if (balanceEnd !== null && balanceEnd !== s.balance_end) {
                  void run(() => a.update.mutateAsync({ balance_end: Number(balanceEnd) }));
                }
                setBalanceEnd(null);
              }}
            />
          ) : <p className="mt-1 text-lg font-bold tabular-nums">{formatEtb(s.balance_end)}</p>}
        </div>
        <Fig label="Matched" value={null} text={`${s.reconciled_count} of ${s.lines.length} lines`} />
      </div>

      {s.problem && open && (
        <div className="flex items-center gap-2 rounded-md border border-warning bg-warning-surface px-3 py-2 text-sm text-warning-foreground">
          <AlertTriangle className="h-4 w-4 shrink-0" /> {s.problem}
        </div>
      )}

      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead className="w-28">Date</TableHead>
              <TableHead>Description</TableHead>
              <TableHead>Reference</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead className="w-40">Match</TableHead>
              <TableHead className="w-24" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {!s.lines.length && (
              <TableRow><TableCell colSpan={6} className="py-8 text-center text-sm text-muted-foreground">No lines yet: import the bank's CSV or add lines by hand.</TableCell></TableRow>
            )}
            {s.lines.map((l) => (
              <TableRow key={l.id} className={`erp-table-row${l.needs_review ? ' bg-destructive-surface' : ''}`}>
                <TableCell>{l.date}</TableCell>
                <TableCell>
                  <div className="font-medium">{l.label}</div>
                  {(l.partner_display || l.partner_name) && <div className="text-xs text-muted-foreground">{l.partner_display || l.partner_name}</div>}
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">{l.ref}</TableCell>
                <TableCell className={`text-right font-semibold tabular-nums ${Number(l.amount) < 0 ? 'text-destructive' : 'text-success-foreground'}`}>
                  {formatEtb(l.amount, false)}
                </TableCell>
                <TableCell>
                  {l.needs_review ? (
                    <Badge variant="outline" className="border-destructive text-destructive">Entry reversed: redo</Badge>
                  ) : l.reconciled ? (
                    <Badge className="bg-success-surface text-success-foreground"><CheckCircle2 className="mr-1 h-3 w-3" /> Matched{l.write_off_entry_id ? ' + posted' : ''}</Badge>
                  ) : (
                    <Badge variant="outline">To match</Badge>
                  )}
                </TableCell>
                <TableCell className="text-right">
                  {editable && !l.reconciled && !l.match_count && (
                    <div className="flex justify-end gap-1">
                      <Button size="sm" onClick={() => setMatching(l)}><Link2 className="mr-1 h-3.5 w-3.5" /> Match</Button>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button size="icon-sm" variant="ghost" aria-label="Delete line" onClick={() => run(() => a.deleteLine.mutateAsync(l.id))}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Delete this line</TooltipContent>
                      </Tooltip>
                    </div>
                  )}
                  {editable && l.match_count > 0 && (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button size="icon-sm" variant="ghost" aria-label="Undo the match" onClick={() => run(() => a.unreconcile.mutateAsync(l.id), 'Match undone')}>
                          <Undo2 className="h-3.5 w-3.5" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>Undo the match{l.write_off_entry_id ? ' (the posted fee is reversed)' : ''}</TooltipContent>
                    </Tooltip>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {matching && (
        <MatchSheet
          line={matching}
          onClose={() => setMatching(null)}
          onMatch={async (ids, writeOff) => {
            try {
              await a.reconcile.mutateAsync({ lineId: matching.id, item_ids: ids, write_off_account_id: writeOff?.account, write_off_label: writeOff?.label });
              toast.success('Line matched');
              setMatching(null);
            } catch (e) {
              toast.error(errorMessage(e));
            }
          }}
          busy={a.reconcile.isPending}
        />
      )}

      <Dialog open={ofxOpen} onOpenChange={setOfxOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Import OFX</DialogTitle></DialogHeader>
          <Textarea rows={8} placeholder="Paste the OFX content here" value={importText} onChange={(e) => setImportText(e.target.value)} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setOfxOpen(false)}>Cancel</Button>
            <Button disabled={!importText.trim() || importOfx.isPending} onClick={async () => {
              try {
                const r = await importOfx.mutateAsync({ statementId: id, body: { ofx: importText.trim() } });
                toast.success(`${r.imported} line(s) imported, ${r.skipped} skipped`);
                setOfxOpen(false);
              } catch (e) { toast.error(errorMessage(e)); }
            }}>
              {importOfx.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />} Import
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={camtOpen} onOpenChange={setCamtOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Import CAMT.053</DialogTitle></DialogHeader>
          <Textarea rows={8} placeholder="Paste the CAMT.053 XML content here" value={importText} onChange={(e) => setImportText(e.target.value)} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setCamtOpen(false)}>Cancel</Button>
            <Button disabled={!importText.trim() || importCamt.isPending} onClick={async () => {
              try {
                const r = await importCamt.mutateAsync({ statementId: id, body: { xml: importText.trim() } });
                toast.success(`${r.imported} line(s) imported, ${r.skipped} skipped`);
                setCamtOpen(false);
              } catch (e) { toast.error(errorMessage(e)); }
            }}>
              {importCamt.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />} Import
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AddLineDialog
        open={lineOpen}
        defaultDate={s.date}
        onOpenChange={setLineOpen}
        busy={a.addLine.isPending}
        onSave={(b) => run(async () => { await a.addLine.mutateAsync(b); setLineOpen(false); }, 'Line added')}
      />
    </div>
  );
}

function Fig({ label, value, text }: { label: string; value: string | null; text?: string }) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-bold tabular-nums">{text ?? formatEtb(value)}</p>
    </div>
  );
}

/** Match one bank line: choose journal items (best candidates first) and, for what is left, an account. */
function MatchSheet({ line, onClose, onMatch, busy }: {
  line: BankStatementLine;
  onClose: () => void;
  onMatch: (itemIds: string[], writeOff?: { account: string; label: string }) => void;
  busy: boolean;
}) {
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const cands = useBankCandidates(line.id, search);
  const accounts = useAccountingAccounts({ active: 'active' });
  const [chosen, setChosen] = useState<Record<string, BankCandidate>>({});
  const [account, setAccount] = useState('');
  const [label, setLabel] = useState(line.label);
  const list = cands.data?.candidates ?? [];
  const chosenList = Object.values(chosen);
  const left = remainderCents(line.amount, chosenList);
  const writeOffAccounts = useMemo(
    () => (accounts.data?.data ?? []).filter((acc) => /^(expense|income)/.test(acc.account_type)),
    [accounts.data],
  );
  const toggle = (c: BankCandidate) => setChosen((m) => {
    const n = { ...m };
    if (n[c.id]) delete n[c.id]; else n[c.id] = c;
    return n;
  });
  const canMatch = chosenList.length > 0 && left === 0 ? true : left !== 0 && !!account;

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="flex w-full flex-col gap-3 sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>Match {formatEtb(line.amount)} · {line.date}</SheetTitle>
          <p className="text-sm text-muted-foreground">{line.label}{line.ref ? ` · ${line.ref}` : ''}</p>
        </SheetHeader>

        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setSearch(q.trim()); }}>
          <Input placeholder="Search payments: number, reference, customer or vendor" value={q} onChange={(e) => setQ(e.target.value)} />
          <Button type="submit" variant="outline" size="icon" aria-label="Search"><Search className="h-4 w-4" /></Button>
        </form>

        <div className="flex-1 overflow-y-auto rounded-md border">
          {cands.isLoading && <div className="p-4"><Loader2 className="h-4 w-4 animate-spin" /></div>}
          {!cands.isLoading && !list.length && <p className="p-4 text-sm text-muted-foreground">No open payment on this account fits. Search, or post the line against an account below.</p>}
          {list.map((c) => (
            <label key={c.id} className={`flex cursor-pointer items-center gap-3 border-b px-3 py-2 text-sm last:border-0 hover:bg-muted ${chosen[c.id] ? 'bg-accent' : ''}`}>
              <Checkbox checked={!!chosen[c.id]} onCheckedChange={() => toggle(c)} aria-label={`Choose ${c.entry_name}`} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-medium">{c.entry_name}</span>
                  {c.exact && <Badge className="h-4 bg-success-surface px-1 text-[10px] text-success-foreground">same amount</Badge>}
                </div>
                <div className="truncate text-xs text-muted-foreground">{c.date} · {[c.partner_name, c.ref, c.label].filter(Boolean).join(' · ')}</div>
              </div>
              <span className="tabular-nums">{formatEtb(c.amount, false)}</span>
            </label>
          ))}
        </div>

        <div className="space-y-2 rounded-md border bg-card p-3 text-sm">
          <div className="flex justify-between"><span>Bank line</span><span className="tabular-nums">{formatEtb(line.amount)}</span></div>
          <div className="flex justify-between"><span>Chosen ({chosenList.length})</span><span className="tabular-nums">{formatEtb(chosenList.reduce((t, c) => t + Number(c.amount), 0))}</span></div>
          <div className={`flex justify-between font-semibold ${left === 0 ? 'text-success-foreground' : 'text-warning-foreground'}`}>
            <span>Left</span><span className="tabular-nums">{formatEtb(left / 100)}</span>
          </div>
          {left !== 0 && (
            <div className="space-y-2 border-t pt-2">
              <Label className="text-xs">Post what is left against (bank fee, interest, rounding)</Label>
              <Select value={account} onValueChange={setAccount}>
                <SelectTrigger aria-label="Account for what is left"><SelectValue placeholder="Choose an account" /></SelectTrigger>
                <SelectContent>
                  {writeOffAccounts.map((acc) => <SelectItem key={acc.id} value={acc.id}>{acc.code} · {acc.name}</SelectItem>)}
                </SelectContent>
              </Select>
              <Input aria-label="Label of the posted entry" value={label} onChange={(e) => setLabel(e.target.value)} />
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={!canMatch || busy} onClick={() => onMatch(chosenList.map((c) => c.id), left !== 0 ? { account, label } : undefined)}>
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Match
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function AddLineDialog({ open, onOpenChange, onSave, busy, defaultDate }: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onSave: (b: { date: string; label: string; ref?: string; partner_name?: string; amount: number }) => void;
  busy: boolean;
  defaultDate: string;
}) {
  const [f, setF] = useState({ date: defaultDate, label: '', ref: '', partner_name: '', amount: '' });
  const valid = f.label.trim() && Number(f.amount) !== 0 && !Number.isNaN(Number(f.amount)) && /^\d{4}-\d{2}-\d{2}$/.test(f.date);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>Add a statement line</DialogTitle></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5"><Label htmlFor="bl-date">Date</Label><DateInput id="bl-date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></div>
          <div className="space-y-1.5">
            <Label htmlFor="bl-amount">Amount (+ in, − out)</Label>
            <Input id="bl-amount" type="number" step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
          </div>
          <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="bl-label">Description</Label><Input id="bl-label" value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} /></div>
          <div className="space-y-1.5"><Label htmlFor="bl-ref">Reference</Label><Input id="bl-ref" value={f.ref} onChange={(e) => setF({ ...f, ref: e.target.value })} /></div>
          <div className="space-y-1.5"><Label htmlFor="bl-partner">Customer or vendor (as the bank writes it)</Label><Input id="bl-partner" value={f.partner_name} onChange={(e) => setF({ ...f, partner_name: e.target.value })} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button disabled={!valid || busy} onClick={() => onSave({ date: f.date, label: f.label.trim(), ref: f.ref.trim() || undefined, partner_name: f.partner_name.trim() || undefined, amount: Number(f.amount) })}>
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Add
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
