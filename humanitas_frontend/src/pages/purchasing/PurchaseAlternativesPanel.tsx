import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCheck, GitCompare, Loader2, Plus, Unlink } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EntityPicker } from '@/components/platform/EntityPicker';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { comparisonNote, isOpenRequest, overBest } from '@/lib/purchaseAlternatives';
import { money, useAlternativeAction, usePurchaseAlternatives, usePurchaseComparison, type PurchaseState } from '@/hooks/usePurchasing';
import { PurchaseStateBadge } from './PurchaseOrdersPage';

const day = (v: string | null | undefined) => (v ? new Date(v).toLocaleDateString() : '—');

/**
 * Alternatives of a request for quotation (Odoo Purchase "Alternatives"): ask other vendors for the
 * same products, compare the offers line by line and choose one (the others are cancelled).
 */
export function PurchaseAlternativesPanel({ orderId, state, vendorId }: { orderId: string; state: PurchaseState; vendorId: string | null }) {
  const { hasPermission } = useAuth();
  const alternatives = usePurchaseAlternatives(orderId);
  const action = useAlternativeAction();
  const [adding, setAdding] = useState(false);
  const [vendor, setVendor] = useState<string | null>(null);
  const [comparing, setComparing] = useState(false);
  const list = alternatives.data ?? [];
  const others = list.filter((o) => o.id !== orderId);
  const open = isOpenRequest(state);
  const mayCreate = open && hasPermission('create_purchase_orders');
  if (!others.length && !mayCreate) return null;

  const create = async () => {
    if (!vendor) return;
    try {
      const created = await action.mutateAsync({ id: orderId, action: 'create', vendorId: vendor }) as { name?: string };
      toast.success(`Alternative ${created?.name ?? ''} created`);
      setAdding(false);
      setVendor(null);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  const unlink = async () => {
    try {
      await action.mutateAsync({ id: orderId, action: 'unlink' });
      toast.success('No longer an alternative');
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <div className="space-y-3 rounded-lg border p-4 text-sm">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold">Alternatives</h3>
        {others.length > 0 && hasPermission('edit_purchase_orders') && (
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={unlink} disabled={action.isPending}
            aria-label="Take this request out of the alternatives" title="Take this request out of the alternatives">
            <Unlink className="h-4 w-4" />
          </Button>
        )}
      </div>
      {alternatives.isLoading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
      {!alternatives.isLoading && !others.length && (
        <p className="text-muted-foreground">Ask other vendors for the same products, then compare their offers.</p>
      )}
      {others.length > 0 && (
        <ul className="space-y-2">
          {others.map((o) => (
            <li key={o.id} className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <Link to={`/purchasing/orders/${o.id}`} className="font-medium text-primary hover:underline">{o.name}</Link>
                <p className="truncate text-xs text-muted-foreground">{o.vendor_name}</p>
              </div>
              <div className="flex flex-col items-end gap-1">
                <span className="tabular-nums">{money(o.amount_untaxed, o.currency)}</span>
                <PurchaseStateBadge state={o.state} />
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        {mayCreate && (
          <Button size="sm" variant="outline" onClick={() => setAdding(true)}><Plus className="mr-1 h-4 w-4" />Create alternative</Button>
        )}
        {others.length > 0 && (
          <Button size="sm" variant="outline" onClick={() => setComparing(true)}><GitCompare className="mr-1 h-4 w-4" />Compare</Button>
        )}
      </div>

      <Dialog open={adding} onOpenChange={(v) => { setAdding(v); if (!v) setVendor(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Create alternative</DialogTitle></DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="alt-vendor">Vendor</Label>
            <EntityPicker id="alt-vendor" type="vendor" value={vendor} onChange={(v) => setVendor(v)} placeholder="Another vendor…"
              excludeIds={[vendorId, ...list.map((o) => o.vendor_id)].filter((x): x is string => !!x)} />
            <p className="text-xs text-muted-foreground">The products and quantities are copied; prices come from this vendor's price list.</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAdding(false)}>Cancel</Button>
            <Button onClick={create} disabled={!vendor || action.isPending}>
              {action.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Create
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {comparing && <CompareDialog orderId={orderId} onClose={() => setComparing(false)} />}
    </div>
  );
}

function CompareDialog({ orderId, onClose }: { orderId: string; onClose: () => void }) {
  const { hasPermission } = useAuth();
  const comparison = usePurchaseComparison(orderId, true);
  const action = useAlternativeAction();
  const c = comparison.data;
  const mayChoose = hasPermission('confirm_purchase_orders');

  const choose = async (id: string, name: string) => {
    try {
      const res = await action.mutateAsync({ id, action: 'choose' }) as { cancelled?: string[] };
      toast.success(`${name} chosen${res?.cancelled?.length ? `; ${res.cancelled.join(', ')} cancelled` : ''}`);
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="max-w-5xl">
        <DialogHeader><DialogTitle>Compare offers</DialogTitle></DialogHeader>
        {comparison.isLoading && <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />}
        {comparison.error && <p className="text-sm text-destructive">{errorMessage(comparison.error)}</p>}
        {c && (
          <div className="max-h-[65vh] overflow-auto">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead className="min-w-40">Product</TableHead>
                  {c.orders.map((o) => (
                    <TableHead key={o.orderId} className="min-w-44 text-right align-bottom">
                      <div className="font-semibold text-foreground">{o.vendorName}</div>
                      <div className="text-xs font-normal">{o.name}</div>
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {c.rows.map((r) => (
                  <TableRow key={r.key} className="erp-table-row">
                    <TableCell className="font-medium">{r.name}</TableCell>
                    {c.orders.map((o) => {
                      const cell = r.cells[o.orderId];
                      const above = overBest(c, r.key, o.orderId);
                      return (
                        <TableCell key={o.orderId} className={`text-right tabular-nums ${cell?.best ? 'bg-success-surface' : ''}`}>
                          {cell ? (
                            <>
                              <div className={cell.best ? 'font-semibold text-success-foreground' : ''}>{money(cell.netUnitPrice, o.currency)}</div>
                              <div className="text-xs text-muted-foreground">{cell.quantity} × = {money(cell.subtotal)}</div>
                              <div className="text-xs text-muted-foreground">{cell.best ? 'Best price' : above ? `+${above}%` : ''} {cell.datePlanned ? `· ${day(cell.datePlanned)}` : ''}</div>
                            </>
                          ) : <span className="text-xs text-muted-foreground">Not offered</span>}
                        </TableCell>
                      );
                    })}
                  </TableRow>
                ))}
                <TableRow className="erp-table-row">
                  <TableCell className="font-semibold">Untaxed total</TableCell>
                  {c.orders.map((o) => (
                    <TableCell key={o.orderId} className="text-right">
                      <div className="font-semibold tabular-nums">{money(o.amountUntaxed, o.currency)}</div>
                      <div className="text-xs text-muted-foreground">Total {money(o.amountTotal, o.currency)} · {day(o.datePlanned)}</div>
                      {comparisonNote(c, o.orderId) && <Badge variant="outline" className="mt-1">{comparisonNote(c, o.orderId)}</Badge>}
                      {mayChoose && isOpenRequest(o.state) && (
                        <Button size="sm" className="mt-2" onClick={() => choose(o.orderId, o.name)} disabled={action.isPending}>
                          <CheckCheck className="mr-1 h-4 w-4" />Choose
                        </Button>
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              </TableBody>
            </Table>
          </div>
        )}
        <p className="text-xs text-muted-foreground">Prices are per unit after discount, before tax. Choosing confirms that request and cancels the other open ones.</p>
      </DialogContent>
    </Dialog>
  );
}
