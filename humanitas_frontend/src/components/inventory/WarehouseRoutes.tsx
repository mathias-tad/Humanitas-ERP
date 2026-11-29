import { useEffect, useState } from 'react';
import { Loader2, Route } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import {
  DELIVERY_OPTIONS, RECEPTION_OPTIONS, flowText, useSetWarehouseRoutes, useWarehouseRoutes,
  type DeliverySteps, type ReceptionSteps,
} from '@/hooks/useInventoryRoutes';

/**
 * How a warehouse receives and delivers (Odoo warehouse routes): 1, 2 or 3 steps each. Saving
 * creates the Input, Quality, Packing and Output locations the route needs.
 */
export function WarehouseRoutes({ warehouseId }: { warehouseId: string }) {
  const { hasPermission } = useAuth();
  const q = useWarehouseRoutes(warehouseId);
  const save = useSetWarehouseRoutes();
  const [reception, setReception] = useState<ReceptionSteps>('one_step');
  const [delivery, setDelivery] = useState<DeliverySteps>('ship_only');
  useEffect(() => {
    if (!q.data) return;
    setReception(q.data.reception_steps);
    setDelivery(q.data.delivery_steps);
  }, [q.data]);
  const canEdit = hasPermission('edit_warehouses');
  const changed = !!q.data && (q.data.reception_steps !== reception || q.data.delivery_steps !== delivery);
  const hint = (opts: { value: string; hint: string }[], v: string) => opts.find((o) => o.value === v)?.hint ?? '';

  const submit = async () => {
    try {
      await save.mutateAsync({ id: warehouseId, input: { reception_steps: reception, delivery_steps: delivery } });
      toast.success('Routes saved');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <section aria-label="Routes" className="space-y-3 rounded-md border p-3">
      <div className="flex items-center gap-2 text-sm font-medium"><Route className="h-4 w-4" /> Routes</div>
      {q.isLoading && <p className="text-xs text-muted-foreground">Loading…</p>}
      {q.data && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="w-reception">Receipts</Label>
              <Select value={reception} onValueChange={(v) => setReception(v as ReceptionSteps)} disabled={!canEdit}>
                <SelectTrigger id="w-reception"><SelectValue /></SelectTrigger>
                <SelectContent>{RECEPTION_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}: {o.hint}</SelectItem>)}</SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">{hint(RECEPTION_OPTIONS, reception)}</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="w-delivery">Deliveries</Label>
              <Select value={delivery} onValueChange={(v) => setDelivery(v as DeliverySteps)} disabled={!canEdit}>
                <SelectTrigger id="w-delivery"><SelectValue /></SelectTrigger>
                <SelectContent>{DELIVERY_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}: {o.hint}</SelectItem>)}</SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">{hint(DELIVERY_OPTIONS, delivery)}</p>
            </div>
          </div>
          {!changed && (
            <div className="space-y-0.5 text-xs text-muted-foreground">
              <p>In: {flowText(q.data.reception_flow)}{q.data.locations.input && q.data.reception_steps !== 'one_step' ? ` (via ${q.data.locations.input})` : ''}</p>
              <p>Out: {flowText(q.data.delivery_flow)}{q.data.locations.output && q.data.delivery_steps !== 'ship_only' ? ` (via ${q.data.locations.output})` : ''}</p>
            </div>
          )}
          {changed && <p className="text-xs text-muted-foreground">New receipts and deliveries follow the new route; open ones keep theirs.</p>}
          {canEdit && (
            <div className="flex justify-end">
              <Button type="button" size="sm" variant="outline" disabled={!changed || save.isPending} onClick={() => void submit()}>
                {save.isPending && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />} Save routes
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
