import { useEffect, useRef } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Loader2, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { errorMessage } from '@/lib/errors';
import { transferPrintOptions, useTransferPrint, type TransferPrintDoc } from '@/hooks/useInventory';
import { DeliverySlip, PackingSlip, PickingList } from '@/components/inventory/TransferDocuments';

const DOCS: TransferPrintDoc[] = ['delivery', 'picking', 'packing'];

/**
 * Print preview for delivery slips, picking lists, and packing slips (A4, ?doc=delivery|picking|packing).
 * ?auto=1 opens the browser print dialog as soon as the transfer loads.
 */
export default function TransferPrintPage() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const q = useTransferPrint(id);
  const printed = useRef(false);

  const requested = params.get('doc') as TransferPrintDoc | null;
  const fallback: TransferPrintDoc =
    q.data?.transfer_type === 'delivery' || q.data?.transfer_type === 'return_out' ? 'delivery' : 'picking';
  const doc: TransferPrintDoc = requested && DOCS.includes(requested) ? requested : fallback;

  useEffect(() => {
    if (q.data && params.get('auto') === '1' && !printed.current) {
      printed.current = true;
      setTimeout(() => window.print(), 300);
    }
  }, [q.data, params]);

  return (
    <div className="min-h-screen bg-muted/40 p-6">
      <div className="no-print mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" size="sm" asChild>
          <Link to="/inventory/transfers"><ArrowLeft className="mr-1 h-4 w-4" /> Back to transfers</Link>
        </Button>
        <div className="flex items-center gap-1">
          {(q.data ? transferPrintOptions(q.data) : DOCS).map((d) => (
            <Button
              key={d}
              variant={doc === d ? 'default' : 'outline'}
              size="sm"
              onClick={() => setParams((p) => { p.set('doc', d); p.delete('auto'); return p; }, { replace: true })}
            >
              {d === 'delivery' ? 'Delivery slip' : d === 'picking' ? 'Picking list' : 'Packing slip'}
            </Button>
          ))}
        </div>
        <Button size="sm" onClick={() => window.print()} disabled={q.isLoading || q.isError}>
          <Printer className="mr-1 h-4 w-4" /> Print or save as PDF
        </Button>
      </div>
      {q.isLoading && <div className="flex justify-center p-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>}
      {q.isError && <div className="p-6 text-sm text-destructive">{errorMessage(q.error)}</div>}
      <div className="print-document mx-auto max-w-[210mm] bg-white p-[10mm] shadow print:p-0 print:shadow-none">
        {q.data && doc === 'delivery' && <DeliverySlip data={q.data} />}
        {q.data && doc === 'picking' && <PickingList data={q.data} />}
        {q.data && doc === 'packing' && <PackingSlip data={q.data} />}
      </div>
    </div>
  );
}
