import { useEffect, useRef, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Loader2, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { errorMessage } from '@/lib/errors';
import { useInvoicePrint, usePaymentPrint } from '@/hooks/useInvoicing';
import { MorInvoice, MorReceipt } from '@/components/invoicing/MorDocument';

/**
 * Print preview of an invoice or credit note (MoR layout). The toolbar is not printed; ?auto=1
 * opens the print dialog as soon as the document is ready (Print button on the invoice).
 */
export default function InvoicePrintPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const q = useInvoicePrint(id);
  const printed = useRef(false);
  useEffect(() => {
    if (q.data && params.get('auto') === '1' && !printed.current) {
      printed.current = true;
      setTimeout(() => window.print(), 300);
    }
  }, [q.data, params]);
  return (
    <PrintShell back={`/invoicing/invoices/${id}`} loading={q.isLoading} error={q.isError ? errorMessage(q.error) : null}>
      {q.data && <MorInvoice data={q.data} />}
    </PrintShell>
  );
}

/** Print preview of a payment as the MoR cash receipt voucher. */
export function PaymentPrintPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const q = usePaymentPrint(id);
  const printed = useRef(false);
  useEffect(() => {
    if (q.data && params.get('auto') === '1' && !printed.current) {
      printed.current = true;
      setTimeout(() => window.print(), 300);
    }
  }, [q.data, params]);
  return (
    <PrintShell back={q.data ? `/invoicing/invoices/${q.data.invoice.id}` : '/invoicing/invoices'} loading={q.isLoading} error={q.isError ? errorMessage(q.error) : null}>
      {q.data && <MorReceipt data={q.data} />}
    </PrintShell>
  );
}

function PrintShell({ back, loading, error, children }: { back: string; loading: boolean; error: string | null; children?: ReactNode }) {
  return (
    <div className="min-h-screen bg-muted/40 p-6">
      <div className="no-print mx-auto mb-4 flex max-w-[210mm] items-center justify-between">
        <Button variant="ghost" size="sm" asChild><Link to={back}><ArrowLeft className="mr-1 h-4 w-4" /> Back</Link></Button>
        <Button size="sm" onClick={() => window.print()} disabled={loading || !!error}><Printer className="mr-1 h-4 w-4" /> Print or save as PDF</Button>
      </div>
      {loading && <div className="flex justify-center p-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>}
      {error && <div className="p-6 text-sm text-destructive">{error}</div>}
      <div className="print-document mx-auto max-w-[210mm] bg-white p-[10mm] shadow print:p-0 print:shadow-none">{children}</div>
    </div>
  );
}
