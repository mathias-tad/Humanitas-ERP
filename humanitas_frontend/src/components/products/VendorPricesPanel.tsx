import { useProductVendorPrices, type VendorPrice } from '@/hooks/useProducts';
import { Loader2, ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useERPModules } from '@/context/ModuleContext';

export function VendorPricesPanel({ productId }: { productId: string }) {
  const { data, isLoading } = useProductVendorPrices(productId);
  const { isModuleSubscribed } = useERPModules();
  const hasPurchasing = isModuleSubscribed('purchasing');

  if (isLoading) return <div className="flex items-center justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  if (!data?.length)
    return (
      <div className="rounded-md border bg-muted/40 px-4 py-6 text-center text-sm text-muted-foreground">
        No vendor prices set.
        {hasPurchasing && <span className="block mt-1">Add vendor prices in the Purchasing module.</span>}
      </div>
    );

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between mb-3">
        <p className="text-xs text-muted-foreground">Vendor prices are managed in the Purchasing module.</p>
        {hasPurchasing && (
          <Button size="sm" variant="outline" onClick={() => window.open('/purchasing/vendor-prices?product_id=' + productId, '_blank')} aria-label="Open in Purchasing">
            <ExternalLink className="h-3.5 w-3.5 mr-1.5" /> Open in Purchasing
          </Button>
        )}
      </div>
      <div className="rounded-md border overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-muted/50">
            <tr>
              <th className="px-3 py-2 text-left font-medium">Vendor</th>
              <th className="px-3 py-2 text-left font-medium">Vendor Code</th>
              <th className="px-3 py-2 text-right font-medium">Min Qty</th>
              <th className="px-3 py-2 text-right font-medium">Price</th>
              <th className="px-3 py-2 text-right font-medium">Lead Days</th>
              <th className="px-3 py-2 text-left font-medium">Validity</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {data.map((vp: VendorPrice) => (
              <tr key={vp.id} className="hover:bg-muted/30">
                <td className="px-3 py-2">{vp.vendor_name}</td>
                <td className="px-3 py-2 text-muted-foreground">{vp.vendor_product_code ?? '—'}</td>
                <td className="px-3 py-2 text-right">{vp.min_quantity}</td>
                <td className="px-3 py-2 text-right font-medium">{Number(vp.price).toFixed(2)} {vp.currency}</td>
                <td className="px-3 py-2 text-right">{vp.lead_days}d</td>
                <td className="px-3 py-2 text-muted-foreground text-xs">
                  {vp.valid_from || vp.valid_to
                    ? `${vp.valid_from ?? '…'} → ${vp.valid_to ?? '…'}`
                    : 'Always'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
