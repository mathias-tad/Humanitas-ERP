import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Loader2, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { errorMessage } from '@/lib/errors';
import { useInvoicePrint, usePaymentPrint } from '@/hooks/useInvoicing';
import { MorInvoice, MorReceipt } from '@/components/invoicing/MorDocument';
import { MorThermalInvoice, MorThermalReceipt, PAPER_SIZES, isThermal, type PaperSize } from '@/components/invoicing/MorThermal';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const PAPER_KEY = 'humanitas.print.paper';

/** A4 or a thermal roll: ?paper=80mm|58mm|a4, else the last one used on this device. */
function usePaper(): [PaperSize, (p: PaperSize) => void] {
  const [params, setParams] = useSearchParams();
  const fromUrl = params.get('paper');
  const [paper, setPaperState] = useState<PaperSize>(() => {
    if (fromUrl === 'a4' || isThermal(fromUrl)) return fromUrl;
    try { const v = localStorage.getItem(PAPER_KEY); if (v === 'a4' || isThermal(v)) return v; } catch { /* no storage */ }
    return 'a4';
  });
  const setPaper = (p: PaperSize) => {
    setPaperState(p);
    try { localStorage.setItem(PAPER_KEY, p); } catch { /* no storage */ }
    const next = new URLSearchParams(params); next.set('paper', p); next.delete('auto'); setParams(next, { replace: true });
  };
  return [paper, setPaper];
}

/**
 * Print preview of an invoice or credit note (MoR layout). The toolbar is not printed; ?auto=1
 * opens the print dialog as soon as the document is ready (Print button on the invoice).
 */
export default function InvoicePrintPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const q = useInvoicePrint(id);
  const [paper, setPaper] = usePaper();
  const printed = useRef(false);
  useEffect(() => {
    if (q.data && params.get('auto') === '1' && !printed.current) {
      printed.current = true;
      setTimeout(() => window.print(), 300);
    }
  }, [q.data, params]);
  return (
    <PrintShell back={`/invoicing/invoices/${id}`} loading={q.isLoading} error={q.isError ? errorMessage(q.error) : null} paper={paper} onPaper={setPaper}>
      {q.data && (isThermal(paper) ? <MorThermalInvoice data={q.data} width={paper} /> : <MorInvoice data={q.data} />)}
    </PrintShell>
  );
}

/** Print preview of a payment as the MoR cash receipt voucher. */
export function PaymentPrintPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const q = usePaymentPrint(id);
  const [paper, setPaper] = usePaper();
  const printed = useRef(false);
  useEffect(() => {
    if (q.data && params.get('auto') === '1' && !printed.current) {
      printed.current = true;
      setTimeout(() => window.print(), 300);
    }
  }, [q.data, params]);
  return (
    <PrintShell back={q.data ? `/invoicing/invoices/${q.data.invoice.id}` : '/invoicing/invoices'} loading={q.isLoading} error={q.isError ? errorMessage(q.error) : null} paper={paper} onPaper={setPaper}>
      {q.data && (isThermal(paper) ? <MorThermalReceipt data={q.data} width={paper} /> : <MorReceipt data={q.data} />)}
    </PrintShell>
  );
}

function PrintShell({ back, loading, error, children, paper, onPaper }: {
  back: string; loading: boolean; error: string | null; children?: ReactNode; paper: PaperSize; onPaper: (p: PaperSize) => void;
}) {
  const thermal = isThermal(paper);
  return (
    <div className="min-h-screen bg-muted/40 p-6">
      <div className="no-print mx-auto mb-4 flex max-w-[210mm] items-center justify-between gap-2">
        <Button variant="ghost" size="sm" asChild><Link to={back}><ArrowLeft className="mr-1 h-4 w-4" /> Back</Link></Button>
        <div className="flex items-center gap-2">
          <Select value={paper} onValueChange={(v) => onPaper(v as PaperSize)}>
            <SelectTrigger className="h-8 w-40" aria-label="Paper"><SelectValue /></SelectTrigger>
            <SelectContent>{PAPER_SIZES.map((p) => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}</SelectContent>
          </Select>
          <Button size="sm" onClick={() => window.print()} disabled={loading || !!error}><Printer className="mr-1 h-4 w-4" /> Print or save as PDF</Button>
        </div>
      </div>
      {loading && <div className="flex justify-center p-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>}
      {error && <div className="p-6 text-sm text-destructive">{error}</div>}
      <div className={`print-document mx-auto bg-white shadow print:p-0 print:shadow-none ${thermal ? (paper === '58mm' ? 'w-[58mm] p-[2mm]' : 'w-[80mm] p-[2mm]') : 'max-w-[210mm] p-[10mm]'}`}>{children}</div>
    </div>
  );
}
