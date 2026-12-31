import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { FileX2, Loader2, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MorInvoice, MorReceipt } from '@/components/invoicing/MorDocument';
import { MorThermalInvoice, MorThermalReceipt } from '@/components/invoicing/MorThermal';
import { usePublicDocument } from '@/hooks/useCustomerMessages';
import type { InvoicePrint } from '@/hooks/useInvoicing';

/**
 * What a customer sees from a link in an email or SMS (/d/<tenant>/<token>): their invoice, credit or
 * debit note, or receipt (with its invoice) in the MoR layout, to read, print or save as PDF. No
 * sign-in; nothing else of the system is reachable from here. Not indexed by search engines.
 */
export default function PublicDocumentPage() {
  const { tenant, token } = useParams();
  const q = usePublicDocument(tenant, token);

  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    const ref = document.createElement('meta');
    ref.name = 'referrer';
    ref.content = 'no-referrer';
    document.head.appendChild(ref);
    return () => { meta.remove(); ref.remove(); };
  }, []);

  // Phones start with the receipt size (readable without zooming); the choice is per visit.
  const [roll, setRoll] = useState(() => typeof window !== 'undefined' && window.innerWidth < 520);
  useEffect(() => {
    const d = q.data?.document as { name?: string; payment?: { name?: string }; seller?: { legal_name?: string } } | undefined;
    if (d) document.title = `${d.payment?.name ?? d.name ?? 'Document'}${d.seller?.legal_name ? ` - ${d.seller.legal_name}` : ''}`;
  }, [q.data]);

  if (q.isLoading) return <div className="flex min-h-screen items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  if (q.isError || !q.data) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
        <FileX2 className="h-10 w-10 text-muted-foreground" />
        <h1 className="text-lg font-semibold">This document cannot be shown</h1>
        <p className="max-w-md text-sm text-muted-foreground">{q.error instanceof Error ? q.error.message : 'This link does not open a document.'}</p>
      </div>
    );
  }
  const d = q.data;
  const inv: InvoicePrint | null = d.kind === 'payment' ? { ...(d.document.invoice as InvoicePrint), seller: d.document.seller, settings: { payment_instructions: null } } : null;
  return (
    <div className="min-h-screen bg-muted/40 p-3 sm:p-6">
      <div className="no-print mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {d.kind === 'payment' ? 'Your receipt and its invoice' : 'Your document'}
          {d.expires_at ? ` · this link works until ${new Date(d.expires_at).toLocaleDateString()}` : ''}
        </p>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => setRoll((v) => !v)} aria-pressed={roll}
            title={roll ? 'Show the full A4 page' : 'Show it as a narrow receipt (easier to read on a phone, prints on a receipt printer)'}>
            {roll ? 'A4 page' : 'Receipt size'}
          </Button>
          <Button size="sm" onClick={() => window.print()}><Printer className="mr-1 h-4 w-4" /> Print or save as PDF</Button>
        </div>
      </div>
      {roll ? (
        <div className="space-y-6">
          <div className="print-document mx-auto w-[80mm] bg-white p-[2mm] shadow print:p-0 print:shadow-none">
            {d.kind === 'invoice' ? <MorThermalInvoice data={d.document} width="80mm" /> : <MorThermalReceipt data={d.document} width="80mm" />}
          </div>
          {inv && <div className="print-document mx-auto w-[80mm] bg-white p-[2mm] shadow print:break-before-page print:p-0 print:shadow-none"><MorThermalInvoice data={inv} width="80mm" /></div>}
        </div>
      ) : (<>
      <style>{'@media print { .fit-page { transform: none !important; height: auto !important; width: auto !important; } }'}</style>
      <FitToWidth>
        <div className="print-document bg-white p-[10mm] shadow print:p-0 print:shadow-none">
          {d.kind === 'invoice' ? <MorInvoice data={d.document} /> : <MorReceipt data={d.document} />}
        </div>
      </FitToWidth>
      {d.kind === 'payment' && (
        <div className="mt-6 print:mt-0 print:break-before-page">
          <FitToWidth>
            <div className="print-document bg-white p-[10mm] shadow print:p-0 print:shadow-none">
              <MorInvoice data={inv!} />
            </div>
          </FitToWidth>
        </div>
      )}
      </>)}
    </div>
  );
}

/** A4 is 210 mm (794 px) wide: on a phone the page is scaled down to the screen so the whole document shows; printing uses the real size. */
const A4 = 794;
function FitToWidth({ children }: { children: ReactNode }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState({ scale: 1, height: 0 });
  useLayoutEffect(() => {
    const measure = () => {
      const w = outer.current?.clientWidth ?? A4;
      const scale = Math.min(1, w / A4);
      setFit({ scale, height: (inner.current?.offsetHeight ?? 0) * scale });
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (ro && outer.current) ro.observe(outer.current);
    if (ro && inner.current) ro.observe(inner.current);
    return () => ro?.disconnect();
  }, []);
  return (
    <div ref={outer} className="mx-auto w-full max-w-[210mm]" style={fit.scale < 1 ? { height: fit.height } : undefined}>
      <div ref={inner} className="fit-page" style={fit.scale < 1 ? { width: A4, transform: `scale(${fit.scale})`, transformOrigin: 'top left' } : undefined}>{children}</div>
    </div>
  );
}
