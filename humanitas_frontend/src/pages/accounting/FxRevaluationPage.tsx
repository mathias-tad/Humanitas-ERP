import { useState } from 'react';
import { ChevronDown, ChevronRight, Loader2, Play } from 'lucide-react';
import { toast } from 'sonner';
import { useNavigate } from 'react-router-dom';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { DateInput } from '@/components/ui/date-input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { formatEtb, useFxRevaluations, useRunFxRevaluation } from '@/hooks/useAccounting';

interface AffectedAccount {
  account_id: string;
  account_code: string;
  account_name: string;
  original_amount: string;
  revalued_amount: string;
  gain_loss: string;
}

interface RevaluationRow {
  id: string;
  date: string;
  rate_date: string;
  total_gain_loss: string;
  entry_id: string | null;
  entry_name: string | null;
  affected_accounts?: AffectedAccount[];
}

const todayIso = () => new Date().toISOString().slice(0, 10);

export default function FxRevaluationPage() {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const canRun = hasPermission('run_fx_revaluation');
  const revaluations = useFxRevaluations();
  const run = useRunFxRevaluation();

  const [date, setDate] = useState(todayIso());
  const [rateDate, setRateDate] = useState(todayIso());
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const toggle = (id: string) => {
    setExpanded((s) => {
      const next = new Set(s);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const submit = () => {
    run
      .mutateAsync({ date, rate_date: rateDate })
      .then((r) => {
        const gl = Number(r.total_gain_loss ?? 0);
        toast.success(`Revaluation posted: ${formatEtb(gl)} net gain/loss`);
      })
      .catch((e) => toast.error(errorMessage(e)));
  };

  const rows: RevaluationRow[] = revaluations.data ?? [];

  return (
    <div className="space-y-5 p-6">
      <PageHeader
        title="FX Revaluation"
        description="Revalue foreign-currency balances using the exchange rates from Sales (currency_exchange_rates)."
      />

      {canRun && (
        <div className="rounded-lg border bg-card p-4">
          <h3 className="mb-3 text-sm font-semibold">Run revaluation</h3>
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="fx-date">Revaluation date</Label>
              <DateInput id="fx-date" value={date} max={todayIso()} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fx-rate-date">Rate date</Label>
              <DateInput id="fx-rate-date" value={rateDate} max={todayIso()} onChange={(e) => setRateDate(e.target.value)} />
            </div>
            <Button disabled={!date || !rateDate || run.isPending} onClick={submit}>
              {run.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Play className="mr-2 h-4 w-4" />}
              Run revaluation
            </Button>
          </div>
        </div>
      )}

      <h3 className="text-sm font-semibold">History</h3>

      {revaluations.isLoading && (
        <div className="flex justify-center p-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      )}

      {!revaluations.isLoading && rows.length === 0 && (
        <div className="rounded-lg border p-12 text-center text-sm text-muted-foreground">No revaluations run yet.</div>
      )}

      {rows.length > 0 && (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10" />
                <TableHead>Date</TableHead>
                <TableHead>Rate date</TableHead>
                <TableHead className="text-right">Net gain / loss</TableHead>
                <TableHead>Journal entry</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => {
                const isExpanded = expanded.has(r.id);
                const gl = Number(r.total_gain_loss);
                return (
                  <TableRow key={r.id} className="group">
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={isExpanded ? 'Collapse' : 'Expand'}
                        title={isExpanded ? 'Collapse' : 'Expand'}
                        onClick={() => toggle(r.id)}
                      >
                        {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                      </Button>
                    </TableCell>
                    <TableCell className="text-sm">{r.date}</TableCell>
                    <TableCell className="text-sm">{r.rate_date}</TableCell>
                    <TableCell className={`text-right font-medium tabular-nums ${gl < 0 ? 'text-destructive' : ''}`}>
                      {formatEtb(gl)}
                    </TableCell>
                    <TableCell>
                      {r.entry_id ? (
                        <Button
                          variant="link"
                          className="h-auto p-0 text-sm"
                          onClick={() => navigate(`/accounting/entries/${r.entry_id}`)}
                        >
                          {r.entry_name ?? r.entry_id}
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {rows.filter((r) => expanded.has(r.id)).map((r) => (
        <div key={`detail-${r.id}`} className="rounded-lg border bg-muted/30 p-4">
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Affected accounts — {r.date}
          </h4>
          {!r.affected_accounts?.length ? (
            <p className="text-sm text-muted-foreground">No detail available.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Account</TableHead>
                  <TableHead className="text-right">Original</TableHead>
                  <TableHead className="text-right">Revalued</TableHead>
                  <TableHead className="text-right">Gain / loss</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {r.affected_accounts.map((a) => (
                  <TableRow key={a.account_id}>
                    <TableCell className="text-sm">{a.account_code} · {a.account_name}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatEtb(a.original_amount, false)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatEtb(a.revalued_amount, false)}</TableCell>
                    <TableCell className={`text-right tabular-nums ${Number(a.gain_loss) < 0 ? 'text-destructive' : ''}`}>
                      {formatEtb(a.gain_loss)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      ))}
    </div>
  );
}
