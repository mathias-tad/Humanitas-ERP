import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileText, Loader2, Receipt, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { errorMessage } from '@/lib/errors';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/context/AuthContext';
import { useShortcuts } from '@/lib/shortcuts';
import { LoadMore } from '@/components/platform/InfiniteList';
import { ActiveScopeBanner } from '@/components/platform/ActiveScopeBanner';
import { useBillPendingConsignment, useConsignmentToBill, type ConsignmentToBillRow } from '@/hooks/useStockRoutes';

const qty = (v: unknown) => Number(v ?? 0).toLocaleString(undefined, { maximumFractionDigits: 4 });
const money = (v: unknown) => Number(v ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dateShort = (v: string | null | undefined) => (v ? new Date(v).toLocaleDateString() : '');

export default function ConsignmentToBillPage() {
  const { hasPermission } = useAuth();
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const list = useConsignmentToBill({ search: term || undefined });
  const { rows, total, isLoading } = list;
  const bill = useBillPendingConsignment();
  const canBill = hasPermission('consume_consignment_stock') && hasPermission('create_vendor_bills');
  const billNow = () => bill.mutateAsync()
    .then((r) => (r.left ? toast.warning(`${r.billed} put on bills; ${r.left} could not be billed`) : toast.success(`${r.billed} put on the vendors' draft bills`)))
    .catch((e) => toast.error(errorMessage(e)));

  useShortcuts([
    { keys: '/', description: 'Search', group: 'Consignment To Bill', run: () => searchRef.current?.focus() },
  ]);

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="Consignment — To Bill"
        description="Consumed consignment stock not yet on a vendor bill. Consumed stock goes on the vendor's draft bill by itself; anything that could not be billed then waits here."
      />
      <ActiveScopeBanner />

      <div className="flex items-center gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input ref={searchRef} placeholder="Search product or vendor…" className="pl-8"
            value={search} onChange={(e) => setSearch(e.target.value)} data-barcode-input />
        </div>
        {total > 0 && <Badge variant="secondary">{total} unbilled</Badge>}
        {total > 0 && canBill && (
          <Button size="sm" className="ml-auto" disabled={bill.isPending} onClick={billNow}>
            {bill.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Receipt className="mr-2 h-4 w-4" />}Put on vendor bills
          </Button>
        )}
      </div>

      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Product</TableHead>
              <TableHead>SKU</TableHead>
              <TableHead>Vendor</TableHead>
              <TableHead className="text-right">Qty</TableHead>
              <TableHead className="text-right">Unit cost</TableHead>
              <TableHead className="text-right">Subtotal</TableHead>
              <TableHead>Reason</TableHead>
              <TableHead>Source</TableHead>
              <TableHead>Date</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r: ConsignmentToBillRow) => (
              <TableRow key={r.id}>
                <TableCell>
                  {hasPermission('view_products') ? (
                    <Link className="text-primary hover:underline" to={`/products/${r.product_id}`}>{r.product_name}</Link>
                  ) : r.product_name}
                </TableCell>
                <TableCell className="text-muted-foreground">{r.sku ?? '—'}</TableCell>
                <TableCell>
                  {r.owner_name ? (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Link className="text-primary hover:underline" to={`/purchasing/orders?search=${encodeURIComponent(r.owner_name)}`}>{r.owner_name}</Link>
                      </TooltipTrigger>
                      <TooltipContent>View vendor's purchase orders</TooltipContent>
                    </Tooltip>
                  ) : r.owner_id}
                </TableCell>
                <TableCell className="text-right tabular-nums">{qty(r.quantity)}</TableCell>
                <TableCell className="text-right tabular-nums">{money(r.unit_cost)}</TableCell>
                <TableCell className="text-right tabular-nums font-medium">{money(r.quantity * r.unit_cost)}</TableCell>
                <TableCell className="capitalize">{r.reason}</TableCell>
                <TableCell className="text-muted-foreground">
                  {r.source_document ? (
                    <Tooltip>
                      <TooltipTrigger asChild><span className="flex items-center gap-1"><FileText className="h-3.5 w-3.5" />{r.source_document}</span></TooltipTrigger>
                      <TooltipContent>Source document</TooltipContent>
                    </Tooltip>
                  ) : '—'}
                </TableCell>
                <TableCell className="text-muted-foreground">{dateShort(r.created_at)}</TableCell>
              </TableRow>
            ))}
            {rows.length === 0 && !isLoading && (
              <TableRow>
                <TableCell colSpan={9} className="text-center py-8 text-muted-foreground">
                  {term ? 'No unbilled consumptions match your search' : 'All consignment consumptions have been billed'}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <LoadMore hasNextPage={!!list.hasNextPage} isFetchingNextPage={list.isFetchingNextPage} fetchNextPage={list.fetchNextPage} loaded={rows.length} total={total} noun="consumptions" />
    </div>
  );
}
