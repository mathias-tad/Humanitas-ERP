import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircle2, Loader2, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
interface QuoteData {
  id: string;
  name: string;
  state: string;
  order_date: string;
  validity_date: string | null;
  commitment_date: string | null;
  currency: string;
  customer_name: string;
  customer_reference: string | null;
  amount_untaxed: string;
  amount_tax: string;
  amount_total: string;
  notes: string | null;
  terms: string | null;
  document_title: string;
  seller: { legal_name: string; tin?: string; vat_number?: string; city?: string };
  lines: {
    id: string;
    display_type: string | null;
    name: string;
    product_name: string | null;
    uom_name: string | null;
    quantity: string;
    unit_price: string;
    discount_percent: string;
    line_total: string;
    tax_amount: string;
    total: string;
  }[];
  options: {
    id: string;
    name: string;
    product_name: string | null;
    quantity: string;
    unit_price: string;
    discount_percent: string;
  }[];
}

const money = (v: string | number, cur = 'ETB') =>
  Number(v ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ' + cur;

export default function CustomerPortalPage() {
  const { tenantSlug, token } = useParams<{ tenantSlug: string; token: string }>();
  const [quote, setQuote] = useState<QuoteData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [accepted, setAccepted] = useState(false);

  const [signOpen, setSignOpen] = useState(false);
  const [signerName, setSignerName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);

  useEffect(() => {
    if (!tenantSlug || !token) return;
    setLoading(true);
    fetch(`/api/portal/${encodeURIComponent(tenantSlug)}/quote/${encodeURIComponent(token)}`, {
      headers: { 'Content-Type': 'application/json' },
    })
      .then(async (res) => {
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.message ?? `Error ${res.status}`);
        }
        return res.json();
      })
      .then((data) => { setQuote(data); setError(null); })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [tenantSlug, token]);

  const initCanvas = useCallback((canvas: HTMLCanvasElement | null) => {
    if (!canvas) return;
    (canvasRef as any).current = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'currentColor';

    const getPos = (e: MouseEvent | TouchEvent) => {
      const rect = canvas.getBoundingClientRect();
      const t = 'touches' in e ? e.touches[0] : e;
      return { x: t.clientX - rect.left, y: t.clientY - rect.top };
    };

    const start = (e: MouseEvent | TouchEvent) => {
      drawingRef.current = true;
      const p = getPos(e);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
    };
    const move = (e: MouseEvent | TouchEvent) => {
      if (!drawingRef.current) return;
      e.preventDefault();
      const p = getPos(e);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    };
    const end = () => { drawingRef.current = false; };

    canvas.addEventListener('mousedown', start);
    canvas.addEventListener('mousemove', move);
    canvas.addEventListener('mouseup', end);
    canvas.addEventListener('mouseleave', end);
    canvas.addEventListener('touchstart', start, { passive: false });
    canvas.addEventListener('touchmove', move, { passive: false });
    canvas.addEventListener('touchend', end);
  }, []);

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
  };

  const doAccept = async () => {
    if (!signerName.trim()) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const sigData = canvas.toDataURL('image/png');
    setSubmitting(true);
    try {
      const res = await fetch(`/api/portal/${encodeURIComponent(tenantSlug!)}/quote/${encodeURIComponent(token!)}/accept`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ signer_name: signerName.trim(), signature_data: sigData }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message ?? `Error ${res.status}`);
      }
      setAccepted(true);
      setSignOpen(false);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (error && !quote) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-4">
        <div className="max-w-md rounded-lg border bg-card p-8 text-center shadow-sm">
          <AlertTriangle className="mx-auto mb-4 h-12 w-12 text-warning-foreground" />
          <h1 className="text-lg font-semibold text-foreground">Unable to load quotation</h1>
          <p className="mt-2 text-sm text-muted-foreground">{error}</p>
        </div>
      </div>
    );
  }

  if (accepted) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-4">
        <div className="max-w-md rounded-lg border bg-card p-8 text-center shadow-sm">
          <CheckCircle2 className="mx-auto mb-4 h-12 w-12 text-success-foreground" />
          <h1 className="text-lg font-semibold text-foreground">Quotation accepted</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Thank you, {signerName}. Your acceptance of {quote?.name} has been recorded.
            The seller has been notified.
          </p>
        </div>
      </div>
    );
  }

  if (!quote) return null;

  const cur = quote.currency || 'ETB';
  const isQuote = quote.state === 'draft' || quote.state === 'sent';

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-4xl p-4 sm:p-8">
        <div className="rounded-lg border bg-card shadow-sm">
          {/* Header */}
          <div className="border-b p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-foreground">{quote.document_title}</h1>
                <p className="mt-1 text-lg text-muted-foreground">{quote.name}</p>
              </div>
              <Badge variant={isQuote ? 'outline' : 'secondary'} className="text-sm">
                {isQuote ? 'Awaiting your approval' : 'Confirmed'}
              </Badge>
            </div>
          </div>

          {/* Parties */}
          <div className="grid gap-6 border-b p-6 sm:grid-cols-2">
            <div>
              <h2 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">From</h2>
              <p className="font-medium text-foreground">{quote.seller.legal_name}</p>
              {quote.seller.tin && <p className="text-sm text-muted-foreground">TIN: {quote.seller.tin}</p>}
              {quote.seller.city && <p className="text-sm text-muted-foreground">{quote.seller.city}</p>}
            </div>
            <div>
              <h2 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">To</h2>
              <p className="font-medium text-foreground">{quote.customer_name}</p>
              {quote.customer_reference && <p className="text-sm text-muted-foreground">Ref: {quote.customer_reference}</p>}
            </div>
          </div>

          {/* Dates */}
          <div className="flex flex-wrap gap-6 border-b px-6 py-3 text-sm">
            <span><span className="text-muted-foreground">Date:</span> {quote.order_date}</span>
            {quote.validity_date && <span><span className="text-muted-foreground">Valid until:</span> {quote.validity_date}</span>}
            {quote.commitment_date && <span><span className="text-muted-foreground">Delivery by:</span> {quote.commitment_date}</span>}
          </div>

          {/* Lines */}
          <div className="p-6">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[40%]">Description</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead className="text-right">Unit Price</TableHead>
                  <TableHead className="text-right">Disc.</TableHead>
                  <TableHead className="text-right">Tax</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {quote.lines.map((l) =>
                  l.display_type === 'line_section' ? (
                    <TableRow key={l.id}>
                      <TableCell colSpan={6} className="bg-muted/50 py-2 font-semibold">{l.name}</TableCell>
                    </TableRow>
                  ) : l.display_type === 'line_note' ? (
                    <TableRow key={l.id}>
                      <TableCell colSpan={6} className="py-1 text-sm italic text-muted-foreground">{l.name}</TableCell>
                    </TableRow>
                  ) : (
                    <TableRow key={l.id}>
                      <TableCell>{l.product_name ?? l.name}{l.uom_name ? ` (${l.uom_name})` : ''}</TableCell>
                      <TableCell className="text-right tabular-nums">{Number(l.quantity)}</TableCell>
                      <TableCell className="text-right tabular-nums">{money(l.unit_price, cur)}</TableCell>
                      <TableCell className="text-right tabular-nums">{Number(l.discount_percent) > 0 ? `${l.discount_percent}%` : '—'}</TableCell>
                      <TableCell className="text-right tabular-nums">{money(l.tax_amount, cur)}</TableCell>
                      <TableCell className="text-right tabular-nums font-medium">{money(l.total, cur)}</TableCell>
                    </TableRow>
                  ),
                )}
              </TableBody>
            </Table>
          </div>

          {/* Options */}
          {quote.options.length > 0 && (
            <div className="border-t px-6 py-4">
              <h3 className="mb-2 text-sm font-semibold text-muted-foreground">Optional Items</h3>
              <div className="text-sm text-muted-foreground">
                {quote.options.map((op) => (
                  <div key={op.id} className="flex items-center justify-between py-1">
                    <span>{op.product_name ?? op.name} (x{op.quantity})</span>
                    <span className="tabular-nums">{money(op.unit_price, cur)}/ea</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Totals */}
          <div className="border-t p-6">
            <div className="flex flex-col items-end gap-1 text-sm">
              <div className="flex w-56 justify-between"><span className="text-muted-foreground">Subtotal</span><span className="tabular-nums font-medium">{money(quote.amount_untaxed, cur)}</span></div>
              <div className="flex w-56 justify-between"><span className="text-muted-foreground">Tax</span><span className="tabular-nums">{money(quote.amount_tax, cur)}</span></div>
              <div className="flex w-56 justify-between border-t pt-1"><span className="font-semibold">Total</span><span className="tabular-nums text-lg font-bold">{money(quote.amount_total, cur)}</span></div>
            </div>
          </div>

          {/* Notes & Terms */}
          {(quote.notes || quote.terms) && (
            <div className="border-t px-6 py-4 text-sm">
              {quote.notes && <div className="mb-2"><span className="font-medium">Notes:</span> <span className="text-muted-foreground">{quote.notes}</span></div>}
              {quote.terms && <div><span className="font-medium">Terms & Conditions:</span> <span className="text-muted-foreground whitespace-pre-line">{quote.terms}</span></div>}
            </div>
          )}

          {/* Accept action */}
          {isQuote && (
            <div className="border-t p-6 text-center">
              <Button size="lg" onClick={() => setSignOpen(true)}>Accept & Sign</Button>
              <p className="mt-2 text-xs text-muted-foreground">By accepting you confirm this quotation and authorize the seller to proceed.</p>
            </div>
          )}

          {error && <p className="px-6 pb-4 text-center text-sm text-destructive">{error}</p>}
        </div>
      </div>

      {/* Signature dialog */}
      <Dialog open={signOpen} onOpenChange={setSignOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Accept quotation</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="signer-name">Your full name</Label>
              <Input id="signer-name" value={signerName} maxLength={200} onChange={(e) => setSignerName(e.target.value)} placeholder="e.g. Abebe Kebede" />
            </div>
            <div className="space-y-1.5">
              <Label>Signature</Label>
              <canvas
                ref={initCanvas}
                width={380}
                height={150}
                className="w-full rounded-md border bg-background touch-none"
                style={{ cursor: 'crosshair' }}
              />
              <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={clearCanvas}>Clear signature</Button>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSignOpen(false)}>Cancel</Button>
            <Button onClick={doAccept} disabled={submitting || !signerName.trim()}>
              {submitting && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
              Accept & Sign
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
