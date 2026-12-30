import { useState } from 'react';
import { Edit2, Loader2, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DateInput } from '@/components/ui/date-input';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { formatEtb, useAccountingAccounts } from '@/hooks/useAccounting';
import {
  useBudgets,
  useSaveBudget,
  useBudgetVsActual,
  useAnalyticAccounts,
  type Budget,
  type BudgetLine,
} from '@/hooks/useAnalyticAccounting';

export default function BudgetsPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('manage_accounting_budgets');

  return (
    <div className="space-y-4 p-6">
      <PageHeader title="Budgets" description="Plan spending by account and analytic dimension, then compare to actuals." />

      <Tabs defaultValue="budgets">
        <TabsList>
          <TabsTrigger value="budgets">Budgets</TabsTrigger>
          <TabsTrigger value="report">Budget vs Actual</TabsTrigger>
        </TabsList>

        <TabsContent value="budgets" className="pt-2">
          <BudgetsTab canManage={canManage} />
        </TabsContent>
        <TabsContent value="report" className="pt-2">
          <ReportTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function BudgetsTab({ canManage }: { canManage: boolean }) {
  const budgets = useBudgets();
  const save = useSaveBudget();
  const analyticAccounts = useAnalyticAccounts({});
  const accounts = useAccountingAccounts({ active: 'active' });

  const [editing, setEditing] = useState<Budget | 'new' | null>(null);
  const [name, setName] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [analyticId, setAnalyticId] = useState('');
  const [state, setState] = useState('draft');
  const [lines, setLines] = useState<BudgetLine[]>([]);

  const openNew = () => {
    setEditing('new');
    setName('');
    setDateFrom('');
    setDateTo('');
    setAnalyticId('');
    setState('draft');
    setLines([]);
  };

  const openEdit = (b: Budget) => {
    setEditing(b);
    setName(b.name);
    setDateFrom(b.date_from);
    setDateTo(b.date_to);
    setAnalyticId(b.analytic_account_id ?? '');
    setState(b.state);
    setLines(b.lines ?? []);
  };

  const updateLine = (i: number, patch: Partial<BudgetLine>) => {
    setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  };
  const addLine = () => setLines((ls) => [...ls, { id: '', budget_id: '', analytic_account_id: '', analytic_account_name: '', account_id: '', date_from: dateFrom, date_to: dateTo, planned_amount: '' } as BudgetLine]);
  const removeLine = (i: number) => setLines((ls) => ls.filter((_, j) => j !== i));

  const submit = () => {
    const id = editing && editing !== 'new' ? editing.id : undefined;
    save
      .mutateAsync({
        id,
        body: {
          name: name.trim(),
          date_from: dateFrom,
          date_to: dateTo,
          analytic_account_id: analyticId || null,
          state,
          lines: lines.filter((l) => l.account_id),
        },
      })
      .then(() => { toast.success(id ? 'Budget updated' : 'Budget created'); setEditing(null); })
      .catch((e) => toast.error(errorMessage(e)));
  };

  const rows: Budget[] = budgets.data ?? [];
  const accts = accounts.data?.data ?? [];
  const analyticList = analyticAccounts.data ?? [];

  return (
    <div className="space-y-3">
      {canManage && (
        <div className="flex justify-end">
          <Button onClick={openNew}><Plus className="mr-2 h-4 w-4" /> New budget</Button>
        </div>
      )}

      {budgets.isLoading && <div className="flex justify-center p-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>}

      {!budgets.isLoading && rows.length === 0 && (
        <div className="rounded-lg border p-12 text-center text-sm text-muted-foreground">No budgets yet.</div>
      )}

      {rows.length > 0 && (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>From</TableHead>
                <TableHead>To</TableHead>
                <TableHead>Analytic account</TableHead>
                <TableHead>State</TableHead>
                {canManage && <TableHead className="w-16 text-right">Edit</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((b) => (
                <TableRow key={b.id}>
                  <TableCell className="font-medium">{b.name}</TableCell>
                  <TableCell className="text-sm">{b.date_from}</TableCell>
                  <TableCell className="text-sm">{b.date_to}</TableCell>
                  <TableCell className="text-sm">{b.analytic_account_name ?? '—'}</TableCell>
                  <TableCell>
                    <Badge variant="outline" className={b.state === 'confirmed' ? 'border-primary text-primary' : 'border-border text-muted-foreground'}>
                      {b.state}
                    </Badge>
                  </TableCell>
                  {canManage && (
                    <TableCell className="text-right">
                      <Button variant="ghost" size="icon-sm" aria-label={`Edit ${b.name}`} title="Edit budget" onClick={() => openEdit(b)}>
                        <Edit2 className="h-3.5 w-3.5" />
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={!!editing} onOpenChange={(v) => !v && setEditing(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader><DialogTitle>{editing === 'new' ? 'New budget' : 'Edit budget'}</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="bg-name">Name</Label>
                <Input id="bg-name" value={name} maxLength={200} onChange={(e) => setName(e.target.value)} placeholder="Q1 2025 Marketing" />
              </div>
              <div className="space-y-1.5">
                <Label>Analytic account (optional)</Label>
                <Select value={analyticId || 'none'} onValueChange={(v) => setAnalyticId(v === 'none' ? '' : v)}>
                  <SelectTrigger aria-label="Analytic account"><SelectValue placeholder="None" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">None</SelectItem>
                    {analyticList.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="bg-from">From</Label>
                <DateInput id="bg-from" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="bg-to">To</Label>
                <DateInput id="bg-to" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>State</Label>
                <Select value={state} onValueChange={setState}>
                  <SelectTrigger aria-label="State"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="draft">Draft</SelectItem>
                    <SelectItem value="confirmed">Confirmed</SelectItem>
                    <SelectItem value="done">Done</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <Label>Budget lines</Label>
              <div className="rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Account</TableHead>
                      <TableHead>Analytic</TableHead>
                      <TableHead className="w-32">From</TableHead>
                      <TableHead className="w-32">To</TableHead>
                      <TableHead className="w-32 text-right">Planned</TableHead>
                      <TableHead className="w-10" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lines.map((l, i) => (
                      <TableRow key={i}>
                        <TableCell className="p-1">
                          <Select value={l.account_id || undefined} onValueChange={(v) => updateLine(i, { account_id: v })}>
                            <SelectTrigger aria-label="Account"><SelectValue placeholder="Account" /></SelectTrigger>
                            <SelectContent>
                              {accts.map((a) => <SelectItem key={a.id} value={a.id}>{a.code} · {a.name}</SelectItem>)}
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell className="p-1">
                          <Select value={l.analytic_account_id || 'none'} onValueChange={(v) => updateLine(i, { analytic_account_id: v === 'none' ? '' : v })}>
                            <SelectTrigger aria-label="Analytic"><SelectValue placeholder="None" /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="none">None</SelectItem>
                              {analyticList.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell className="p-1">
                          <DateInput value={l.date_from} onChange={(e) => updateLine(i, { date_from: e.target.value })} />
                        </TableCell>
                        <TableCell className="p-1">
                          <DateInput value={l.date_to} onChange={(e) => updateLine(i, { date_to: e.target.value })} />
                        </TableCell>
                        <TableCell className="p-1">
                          <Input type="number" min={0} step="0.01" value={l.planned_amount} onChange={(e) => updateLine(i, { planned_amount: e.target.value })} />
                        </TableCell>
                        <TableCell className="p-1">
                          <Button variant="ghost" size="icon-sm" aria-label="Remove line" title="Remove line" onClick={() => removeLine(i)}>
                            <span className="text-xs">x</span>
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <Button variant="outline" size="sm" onClick={addLine}><Plus className="mr-1 h-3.5 w-3.5" /> Add line</Button>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button disabled={!name.trim() || !dateFrom || !dateTo || save.isPending} onClick={submit}>
              {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ReportTab() {
  const [budgetId, setBudgetId] = useState('');
  const budgets = useBudgets();
  const report = useBudgetVsActual(budgetId || undefined);

  const rows: Budget[] = budgets.data ?? [];
  const data = report.data?.lines ?? [];

  return (
    <div className="space-y-3">
      <div className="flex items-end gap-3">
        <div className="space-y-1.5">
          <Label>Budget</Label>
          <Select value={budgetId || undefined} onValueChange={setBudgetId}>
            <SelectTrigger className="w-64" aria-label="Select budget"><SelectValue placeholder="Choose a budget" /></SelectTrigger>
            <SelectContent>
              {rows.map((b) => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>

      {report.isLoading && <div className="flex justify-center p-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>}

      {!report.isLoading && budgetId && data.length === 0 && (
        <div className="rounded-lg border p-12 text-center text-sm text-muted-foreground">No budget lines to compare.</div>
      )}

      {data.length > 0 && (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Account</TableHead>
                <TableHead>Analytic</TableHead>
                <TableHead className="text-right">Planned</TableHead>
                <TableHead className="text-right">Actual</TableHead>
                <TableHead className="text-right">Variance</TableHead>
                <TableHead className="text-right">%</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.map((l, i) => {
                const v = Number(l.variance);
                const pct = l.variance_pct != null ? Number(l.variance_pct) : 0;
                return (
                  <TableRow key={i}>
                    <TableCell className="text-sm">{l.account_code ?? ''} · {l.account_name ?? ''}</TableCell>
                    <TableCell className="text-sm">{l.analytic_account_name ?? '—'}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatEtb(l.planned, false)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatEtb(l.actual, false)}</TableCell>
                    <TableCell className={`text-right tabular-nums ${v < 0 ? 'text-destructive' : ''}`}>{formatEtb(l.variance, false)}</TableCell>
                    <TableCell className={`text-right tabular-nums ${v < 0 ? 'text-destructive' : ''}`}>{pct.toFixed(1)}%</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
