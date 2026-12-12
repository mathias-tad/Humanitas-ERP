import { FileText, Loader2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { errorMessage } from '@/lib/errors';
import { useRfqsFromNeeds } from '@/hooks/usePurchasing';

export interface ReplenishmentNeed {
  product_id: string;
  quantity: number;
  warehouse_id?: string | null;
}

/**
 * Replenishment -> requests for quotation (Purchasing <-> Inventory bridge, featureslist §2): one
 * request per preferred vendor (from the vendor price lists) for the selected products, so buying
 * goes through Purchasing with approval and receipts. Products without a vendor price are named.
 */
export function ReplenishmentRfqButton({ needs, onDone }: { needs: ReplenishmentNeed[]; onDone?: () => void }) {
  const navigate = useNavigate();
  const make = useRfqsFromNeeds();
  const usable = needs.filter((n) => n.quantity > 0);
  if (!usable.length) return null;
  const run = async () => {
    try {
      const r = await make.mutateAsync(usable.map((n) => ({ product_id: n.product_id, quantity: n.quantity, ...(n.warehouse_id ? { warehouse_id: n.warehouse_id } : {}) })));
      if (r.created.length) {
        toast.success(`${r.created.map((c) => `${c.name} (${c.vendor_name})`).join(', ')} created`, {
          action: r.created.length === 1 ? { label: 'Open', onClick: () => navigate(`/purchasing/orders/${r.created[0].id}`) } : { label: 'Open requests', onClick: () => navigate('/purchasing/rfqs') },
        });
      }
      if (r.without_vendor.length) {
        toast.warning(`No vendor price for ${r.without_vendor.map((p) => p.name).join(', ')}. Add one in Purchasing → Vendor prices.`);
      }
      onDone?.();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  return (
    <Button size="sm" variant="outline" disabled={make.isPending} onClick={() => { void run(); }} title="One request for quotation per preferred vendor">
      {make.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <FileText className="mr-1 h-4 w-4" />} Create requests for quotation ({usable.length})
    </Button>
  );
}
