import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Loader2, Wallet } from 'lucide-react';
import { PageHeader } from '@/components/design-system/PageHeader';
import { LoadMore } from '@/components/platform/InfiniteList';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DateInput } from '@/components/ui/date-input';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatEtb } from '@/hooks/useAccounting';
import { useInfiniteBatches, type BatchState } from '@/hooks/useVendorPayments';
import { errorMessage } from '@/lib/errors';

export const BATCH_TONE: Record<BatchState, string> = {
  paid: 'text-success-foreground',
  partly_cancelled: 'text-warning-foreground',
  cancelled: 'text-muted-foreground line-through',
};

/** Payment batches (/invoicing/payment-batches): every batch of vendor payments, newest first. */
export default function PaymentBatchesPage() {
  const navigate = useNavigate();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [search, setSearch] = useState('');
  const list = useInfiniteBatches({ from: from || undefined, to: to || undefined, search: search.trim() || undefined });
  return (
    <div className="space-y-4 p-3 sm:p-6">
      <PageHeader
        title="Payment batches"
        description="Vendor bills paid together: one date, one way, a reference and a bank file."
        actions={
          <Button size="sm" asChild>
            <Link to="/invoicing/bills-to-pay"><Wallet className="mr-1 h-4 w-4" /> Bills to pay</Link>
          </Button>
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        <DateInput value={from} onChange={(e) => setFrom(e.target.value)} className="h-9 w-auto min-w-[15rem] text-xs" aria-label="From" />
        <DateInput value={to} onChange={(e) => setTo(e.target.value)} className="h-9 w-auto min-w-[15rem] text-xs" aria-label="To" />
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search batch, reference or vendor" className="h-9 w-[16rem] text-xs" aria-label="Search" />
      </div>
      {list.isError && <p className="text-sm text-destructive">{errorMessage(list.error)}</p>}
      <Card className="gap-0 py-0">
        <CardContent className="p-0">
          <Table persistKey="payment-batches">
            <TableHeader>
              <TableRow>
                <TableHead>Batch</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Paid by</TableHead>
                <TableHead>Reference</TableHead>
                <TableHead className="text-right">Vendors</TableHead>
                <TableHead className="text-right">Bills</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead>Status</TableHead>
                <TableHead defaultHidden>Memo</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.isLoading && (
                <TableRow><TableCell colSpan={9} className="py-8 text-center"><Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" /></TableCell></TableRow>
              )}
              {!list.isLoading && list.rows.length === 0 && (
                <TableRow><TableCell colSpan={9} className="py-8 text-center text-muted-foreground">No payment batches yet. Pay bills together from Bills to pay.</TableCell></TableRow>
              )}
              {list.rows.map((b) => (
                <TableRow key={b.id} className="cursor-pointer" onClick={() => navigate(`/invoicing/payment-batches/${b.id}`)}>
                  <TableCell className="font-medium">
                    <Link to={`/invoicing/payment-batches/${b.id}`} onClick={(e) => e.stopPropagation()} className="hover:underline">{b.name}</Link>
                  </TableCell>
                  <TableCell className="tabular-nums">{b.payment_date}</TableCell>
                  <TableCell>{b.payment_mode}</TableCell>
                  <TableCell>{b.reference ?? ''}</TableCell>
                  <TableCell className="text-right tabular-nums">{b.vendors}</TableCell>
                  <TableCell className="text-right tabular-nums">{b.bill_count}</TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">{formatEtb(b.amount_total, false)}</TableCell>
                  <TableCell><Badge variant="outline" className={BATCH_TONE[b.state]}>{b.state_label}</Badge></TableCell>
                  <TableCell>{b.memo ?? ''}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <LoadMore hasNextPage={!!list.hasNextPage} isFetchingNextPage={list.isFetchingNextPage} fetchNextPage={list.fetchNextPage} loaded={list.rows.length} total={list.total} noun="batches" />
    </div>
  );
}
