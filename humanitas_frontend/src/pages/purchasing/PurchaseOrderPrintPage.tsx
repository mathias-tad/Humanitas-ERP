import { useEffect, useRef } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Loader2, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { errorMessage } from '@/lib/errors';
import { usePurchasePrint } from '@/hooks/usePurchasing';
import { PurchaseDocument } from '@/components/purchasing/PurchaseDocument';

/**
 * Print preview of a request for quotation or purchase order (A4). The toolbar is hidden when
 * printing; ?auto=1 opens the browser print dialog as soon as the order is loaded.
 */
export default function PurchaseOrderPrintPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const q = usePurchasePrint(id);
  const printed = useRef(false);

  useEffect(() => {
    if (q.data && params.get('auto') === '1' && !printed.current) {
      printed.current = true;
      setTimeout(() => window.print(), 300);
    }
  }, [q.data, params]);

  return (
    <div className="min-h-screen bg-muted/40 p-6">
      <div className="no-print mx-auto mb-4 flex max-w-[210mm] items-center justify-between">
        <Button variant="ghost" size="sm" asChild>
          <Link to={`/purchasing/orders/${id}`}><ArrowLeft className="mr-1 h-4 w-4" /> Back</Link>
        </Button>
        <Button size="sm" onClick={() => window.print()} disabled={q.isLoading || q.isError}>
          <Printer className="mr-1 h-4 w-4" /> Print or save as PDF
        </Button>
      </div>
      {q.isLoading && <div className="flex justify-center p-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>}
      {q.isError && <div className="p-6 text-sm text-destructive">{errorMessage(q.error)}</div>}
      <div className="print-document mx-auto max-w-[210mm] bg-white p-[10mm] shadow print:p-0 print:shadow-none">
        {q.data && <PurchaseDocument data={q.data} />}
      </div>
    </div>
  );
}
