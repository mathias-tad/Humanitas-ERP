import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, Link2, Loader2, Phone, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { EntityPicker } from '@/components/platform/EntityPicker';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import {
  usePhoneOrders, useLinkPhoneOrderToSO, useRequestAiDraft,
  type PhoneOrderRow, type PhoneOrderState,
} from '@/hooks/useSales';

const STATE_LABELS: Record<PhoneOrderState, string> = {
  draft: 'Draft', confirmed: 'Confirmed', converted: 'Converted to SO', cancelled: 'Cancelled',
};

const STATE_COLORS: Record<PhoneOrderState, string> = {
  draft: 'bg-muted text-muted-foreground',
  confirmed: 'bg-primary/10 text-primary',
  converted: 'bg-success-surface text-success-foreground',
  cancelled: 'bg-destructive/10 text-destructive',
};

export default function SalesPhoneOrdersPage() {
  const { hasPermission } = useAuth();
  const [stateFilter, setStateFilter] = useState('');
  const orders = usePhoneOrders({ state: (stateFilter || undefined) as PhoneOrderState | undefined });
  const linkToSO = useLinkPhoneOrderToSO();
  const requestDraft = useRequestAiDraft();

  const [linkOpen, setLinkOpen] = useState<PhoneOrderRow | null>(null);
  const [linkOrderId, setLinkOrderId] = useState<string | null>(null);

  const doLink = async () => {
    if (!linkOpen || !linkOrderId) return;
    try {
      const res = await linkToSO.mutateAsync({ id: linkOpen.id, order_id: linkOrderId });
      toast.success(`Linked to ${res.order_name}`);
      setLinkOpen(null);
      setLinkOrderId(null);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const doAiDraft = async (id: string) => {
    try {
      await requestDraft.mutateAsync(id);
      toast.success('AI draft requested');
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const data = orders.data?.data ?? [];

  return (
    <div className="space-y-4 p-6">
      <PageHeader title="Phone orders" description="Orders captured over the phone, with optional AI draft quotations." />

      <div className="flex flex-wrap items-center gap-3">
        <Select value={stateFilter || '__all__'} onValueChange={(v) => setStateFilter(v === '__all__' ? '' : v)}>
          <SelectTrigger className="w-40" aria-label="Filter by state"><SelectValue placeholder="All states" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">All states</SelectItem>
            {(Object.keys(STATE_LABELS) as PhoneOrderState[]).map((s) => <SelectItem key={s} value={s}>{STATE_LABELS[s]}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {orders.isLoading ? (
        <div className="flex justify-center p-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      ) : (
        <div className="rounded-lg border">
          <Table>
            <TableHeader className="erp-table-header">
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Agent</TableHead>
                <TableHead>Call notes</TableHead>
                <TableHead>State</TableHead>
                <TableHead>Linked order</TableHead>
                <TableHead className="w-32" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.length === 0 && (
                <TableRow><TableCell colSpan={6} className="py-8 text-center text-sm text-muted-foreground">No phone orders recorded yet.</TableCell></TableRow>
              )}
              {data.map((po) => (
                <TableRow key={po.id} className="erp-table-row">
                  <TableCell className="text-xs whitespace-nowrap">{new Date(po.created_at).toLocaleString()}</TableCell>
                  <TableCell>{po.created_by_name ?? '—'}</TableCell>
                  <TableCell className="max-w-[300px] truncate text-sm">{po.notes ?? po.transcript ?? '—'}</TableCell>
                  <TableCell><Badge className={`border-0 ${STATE_COLORS[po.state]}`}>{STATE_LABELS[po.state] ?? po.state}</Badge></TableCell>
                  <TableCell>
                    {po.order_id ? (
                      <Link to={`/sales/orders/${po.order_id}`} className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
                        {po.order_name} <ExternalLink className="h-3 w-3" />
                      </Link>
                    ) : '—'}
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      {!po.order_id && po.state !== 'cancelled' && hasPermission('edit_phone_orders') && (
                        <Button variant="outline" size="sm" aria-label="Link to sales order" onClick={() => { setLinkOpen(po); setLinkOrderId(null); }}>
                          <Link2 className="mr-1 h-3.5 w-3.5" /> Link
                        </Button>
                      )}
                      {!po.ai_draft && po.state === 'draft' && hasPermission('create_phone_orders') && (
                        <Button variant="ghost" size="sm" aria-label="Request AI draft quotation" onClick={() => doAiDraft(po.id)} disabled={requestDraft.isPending}>
                          <Sparkles className="mr-1 h-3.5 w-3.5" /> AI draft
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={!!linkOpen} onOpenChange={(v) => !v && setLinkOpen(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Link phone order to a sales order</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              <Phone className="inline h-4 w-4 mr-1" />
              {linkOpen?.notes ?? linkOpen?.transcript ?? 'No call notes'}
            </p>
            <div className="space-y-1.5">
              <Label>Sales order</Label>
              <EntityPicker type="sales_order" value={linkOrderId} valueLabel={null} placeholder="Choose a sales order…"
                onChange={(id) => setLinkOrderId(id)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLinkOpen(null)}>Cancel</Button>
            <Button onClick={doLink} disabled={!linkOrderId || linkToSO.isPending}>
              {linkToSO.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
              Link
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

