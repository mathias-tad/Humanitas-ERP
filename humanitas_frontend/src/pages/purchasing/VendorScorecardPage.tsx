import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, RefreshCw, Star } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { money, useCalculateScorecard, useVendorScorecard } from '@/hooks/usePurchasing';

function ScoreBar({ label, score }: { label: string; score: number | null }) {
  const pct = score != null ? Math.min(score, 100) : 0;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium">{label}</span>
        <span className="text-sm tabular-nums text-muted-foreground">{score?.toFixed(1) ?? '—'}%</span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function OverallScore({ score }: { score: number | null }) {
  if (score == null) return <span className="text-3xl font-bold text-muted-foreground">—</span>;
  const filled = Math.round(score / 20);
  return (
    <div className="flex items-center gap-2">
      <span className="text-3xl font-bold tabular-nums">{score.toFixed(1)}%</span>
      <div className="flex gap-0.5">
        {[1, 2, 3, 4, 5].map((s) => (
          <Star key={s} className={`h-5 w-5 ${s <= filled ? 'fill-warning-foreground text-warning-foreground' : 'text-muted-foreground/30'}`} />
        ))}
      </div>
    </div>
  );
}

function currentQuarter(): string {
  const d = new Date();
  const q = Math.ceil((d.getMonth() + 1) / 3);
  return `${d.getFullYear()}-Q${q}`;
}

const day = (v: string | null | undefined) => (v ? new Date(v).toLocaleDateString() : '—');

export default function VendorScorecardPage() {
  const { id } = useParams();
  const { hasPermission } = useAuth();
  const vendor = useVendorScorecard(id);
  const calc = useCalculateScorecard();
  const v = vendor.data;

  const recalculate = () => calc.mutateAsync({ id: id!, period: currentQuarter() }).then(() => toast.success('Scorecard recalculated')).catch((e) => toast.error(errorMessage(e)));

  if (vendor.isLoading) {
    return <div className="space-y-4 p-6"><Skeleton className="h-8 w-48" /><Skeleton className="h-64 w-full" /></div>;
  }
  if (!v) return <div className="p-6 text-muted-foreground">Vendor scorecard not found.</div>;

  return (
    <div className="space-y-6 p-6">
      <div className="flex items-center gap-3">
        <Link to="/purchasing/vendors" className="text-muted-foreground hover:text-foreground"><ArrowLeft className="h-5 w-5" /></Link>
        <h1 className="text-xl font-semibold">{v.vendor_name}</h1>
        {v.vendor_tin && <Badge variant="outline">TIN {v.vendor_tin}</Badge>}
        <div className="ml-auto flex gap-2">
          {hasPermission('calculate_vendor_scorecards') && (
            <Button variant="outline" onClick={recalculate} disabled={calc.isPending}>
              <RefreshCw className={`mr-2 h-4 w-4 ${calc.isPending ? 'animate-spin' : ''}`} /> Recalculate
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <div className="rounded-lg border p-6 space-y-4">
          <h2 className="text-lg font-semibold">Overall Score</h2>
          <OverallScore score={v.overall_score} />
          <p className="text-xs text-muted-foreground">
            Based on {v.total_orders} order{v.total_orders !== 1 ? 's' : ''} and {v.total_returns} return{v.total_returns !== 1 ? 's' : ''}.
            {v.last_calculated_at && <> Last calculated {day(v.last_calculated_at)}.</>}
          </p>
        </div>

        <div className="rounded-lg border p-6 space-y-4">
          <h2 className="text-lg font-semibold">Score Breakdown</h2>
          <ScoreBar label="On-time delivery" score={v.on_time_score} />
          <ScoreBar label="Price competitiveness" score={v.price_score} />
          <ScoreBar label="Quality" score={v.quality_score} />
          <ScoreBar label="Responsiveness" score={v.responsiveness_score} />
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <div className="space-y-2">
          <h2 className="text-lg font-semibold">Order History</h2>
          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Order</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead>On time</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {v.order_history.length === 0 && (
                  <TableRow><TableCell colSpan={4} className="py-6 text-center text-muted-foreground">No orders yet.</TableCell></TableRow>
                )}
                {v.order_history.map((o) => (
                  <TableRow key={o.id} className="erp-table-row cursor-pointer" onClick={() => window.location.href = `/purchasing/orders/${o.id}`}>
                    <TableCell className="font-medium">{o.name}</TableCell>
                    <TableCell className="text-sm">{day(o.date)}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(o.amount_total)}</TableCell>
                    <TableCell>
                      <Badge variant={o.on_time ? 'success-surface' : 'destructive-surface'}>{o.on_time ? 'Yes' : 'Late'}</Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>

        <div className="space-y-2">
          <h2 className="text-lg font-semibold">Return History</h2>
          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Return</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {v.return_history.length === 0 && (
                  <TableRow><TableCell colSpan={3} className="py-6 text-center text-muted-foreground">No returns.</TableCell></TableRow>
                )}
                {v.return_history.map((r) => (
                  <TableRow key={r.id} className="erp-table-row cursor-pointer" onClick={() => window.location.href = `/purchasing/returns/${r.id}`}>
                    <TableCell className="font-medium">{r.name}</TableCell>
                    <TableCell className="text-sm">{day(r.date)}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(r.amount)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      </div>
    </div>
  );
}
