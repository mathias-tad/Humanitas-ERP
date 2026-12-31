import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Check, Loader2, RefreshCw, Search, Send, ShieldCheck, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DateInput } from '@/components/ui/date-input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { money } from '@/lib/printFormat';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import {
  CERT_EIMS_LABELS, CERT_STATE_LABELS,
  certActions, useCancelCert, useCert, useConfirmCert, useCreateCert, useDeleteCert, useLookupIrn, useRetryCert, useSendCert, useUpdateCert,
  type CertEimsStatus, type CertInput, type CertState, type CertUpdateInput, type IrnLookup, type MorVendorInvoice,
} from '@/hooks/useWithholdingCertificates';
import { useBill } from '@/hooks/useVendorBills';
import { MorQr } from '@/components/invoicing/MorQr';

const num = (v: unknown) => Number(v ?? 0) || 0;
const r2 = (v: number) => Math.round((v + (v >= 0 ? 1e-9 : -1e-9)) * 100) / 100;
const day = (v: string | null | undefined) => (v ? String(v).slice(0, 10) : '');

const STATE_STYLE: Record<CertState, string> = {
  draft: 'bg-muted-foreground/10 text-foreground', confirmed: 'bg-primary/10 text-primary',
  sent: 'bg-warning/10 text-warning-foreground', cancelled: 'bg-rose-500/10 text-rose-700',
};
const EIMS_STYLE: Record<CertEimsStatus, string> = {
  draft: 'bg-muted-foreground/10 text-muted-foreground', ready: 'bg-sky-500/10 text-sky-700',
  pending: 'bg-warning/10 text-warning-foreground', queued: 'bg-warning/10 text-warning-foreground',
  registered: 'bg-emerald-500/10 text-emerald-700', refused: 'bg-rose-500/10 text-rose-700', failed: 'bg-rose-500/10 text-rose-700',
};

export default function WithholdingCertificatePage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  // The /new route has no :id parameter.
  const isNew = !id || id === 'new';

  const certQ = useCert(isNew ? undefined : id);
  const cert = certQ.data;

  const billIdParam = searchParams.get('bill_id') ?? cert?.vendor_bill_id ?? undefined;
  const billQ = useBill(billIdParam);
  const bill = billQ.data;

  // Form state
  const [invoiceIrn, setInvoiceIrn] = useState('');
  const [withholdType, setWithholdType] = useState('TWHT');
  const [withholdRate, setWithholdRate] = useState(3);
  const [preTaxAmount, setPreTaxAmount] = useState(0);
  const [withholdingAmount, setWithholdingAmount] = useState(0);
  const [reason, setReason] = useState('Income tax withholding on vendor payment');
  const [manualReceipt, setManualReceipt] = useState('');
  const [certDate, setCertDate] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');

  // The supplier's invoice from MoR (new certificate by IRN)
  const lookup = useLookupIrn();
  const [found, setFound] = useState<IrnLookup | null>(null);

  // Cancel dialog
  const [showCancel, setShowCancel] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  // Populate form from cert or bill
  useEffect(() => {
    if (cert) {
      setInvoiceIrn(cert.invoice_irn ?? '');
      setWithholdType(cert.withhold_type ?? 'TWHT');
      setWithholdRate(num(cert.withhold_rate));
      setPreTaxAmount(num(cert.pre_tax_amount));
      setWithholdingAmount(num(cert.withholding_amount));
      setReason(cert.reason ?? 'Income tax withholding on vendor payment');
      setManualReceipt(cert.manual_receipt_number ?? '');
      setCertDate(day(cert.certificate_date) || new Date().toISOString().slice(0, 10));
      setNotes(cert.notes ?? '');
    } else if (isNew && bill) {
      if (bill.vendor_invoice_irn) setInvoiceIrn((v) => v || String(bill.vendor_invoice_irn));
      const pre = r2(num(bill.amount_untaxed ?? bill.amount_total));
      setPreTaxAmount(pre);
      setWithholdingAmount(r2(pre * 0.03));
    }
  }, [cert, bill, isNew]);

  // Auto-calculate withholding when rate or pre-tax changes
  useEffect(() => {
    if (isNew || cert?.state === 'draft') {
      setWithholdingAmount(r2(preTaxAmount * (withholdRate / 100)));
    }
  }, [preTaxAmount, withholdRate, isNew, cert?.state]);

  const createMutation = useCreateCert();
  const updateMutation = useUpdateCert();
  const deleteMutation = useDeleteCert();
  const confirmMutation = useConfirmCert();
  const sendMutation = useSendCert();
  const retryMutation = useRetryCert();
  const cancelMutation = useCancelCert();

  const saving = createMutation.isPending || updateMutation.isPending;
  const actions = cert ? certActions(cert, hasPermission) : [];

  async function handleLookup() {
    const irn = invoiceIrn.trim();
    if (!irn) { toast.error('Enter the IRN printed on the supplier\'s invoice'); return; }
    try {
      const r = await lookup.mutateAsync(irn);
      setFound(r);
      if (r.existing) { toast.info(`${r.existing.certificate_number ?? 'A certificate'} already exists for this invoice`); return; }
      setWithholdType(r.suggested.withhold_type);
      setWithholdRate(num(r.suggested.withhold_rate));
      setPreTaxAmount(r2(num(r.suggested.pre_tax_amount)));
      toast.success(`Found ${r.invoice.document_number ?? 'the invoice'} from ${r.invoice.seller.legal_name ?? r.invoice.seller.tin} at MoR`);
    } catch (e) { setFound(null); toast.error(errorMessage(e)); }
  }

  async function handleSave(sendAfter = false) {
    if (isNew) {
      if (!invoiceIrn.trim()) { toast.error('The seller\'s MoR invoice IRN is required'); return; }
      if (!billIdParam && !found) { toast.error('Get the invoice from MoR first'); return; }
      if (found?.existing) { toast.error(`${found.existing.certificate_number ?? 'A certificate'} already exists for this invoice`); return; }
      const input: CertInput = {
        vendor_bill_id: billIdParam ?? found?.bill?.id ?? undefined,
        invoice_irn: invoiceIrn.trim(),
        withhold_type: withholdType,
        withhold_rate: withholdRate,
        pre_tax_amount: preTaxAmount,
        withholding_amount: withholdingAmount,
        reason: reason.trim() || undefined,
        manual_receipt_number: manualReceipt.trim() || undefined,
        certificate_date: certDate,
        notes: notes.trim() || undefined,
      };
      try {
        const created = await createMutation.mutateAsync(input);
        if (sendAfter) {
          // Confirm and ask MoR for the withholding receipt in one go.
          try {
            await confirmMutation.mutateAsync({ id: created.id, invoice_irn: undefined });
            const res = await sendMutation.mutateAsync(created.id);
            if (res.rrn) toast.success(`${created.certificate_number} registered with MoR (RRN: ${res.rrn})`);
            else toast.info(res.message || 'Queued for MoR');
          } catch (e) { toast.error(`${created.certificate_number} was created but not sent: ${errorMessage(e)}`); }
        } else {
          toast.success(`Created ${created.certificate_number}`);
        }
        navigate(`/invoicing/withholding-certificates/${created.id}`, { replace: true });
      } catch (e) { toast.error(errorMessage(e)); }
    } else if (cert && cert.state === 'draft') {
      const input: CertUpdateInput = {
        invoice_irn: invoiceIrn.trim(),
        withhold_type: withholdType,
        withhold_rate: withholdRate,
        pre_tax_amount: preTaxAmount,
        withholding_amount: withholdingAmount,
        reason: reason.trim() || undefined,
        manual_receipt_number: manualReceipt.trim() || undefined,
        certificate_date: certDate,
        notes: notes.trim() || undefined,
      };
      try {
        await updateMutation.mutateAsync({ id: cert.id, input });
        toast.success('Saved');
      } catch (e) { toast.error(errorMessage(e)); }
    }
  }

  async function handleConfirm() {
    if (!cert) return;
    try {
      await confirmMutation.mutateAsync({ id: cert.id, invoice_irn: invoiceIrn.trim() || undefined });
      toast.success('Certificate confirmed — ready to send to MoR');
    } catch (e) { toast.error(errorMessage(e)); }
  }

  async function handleSend() {
    if (!cert) return;
    try {
      const res = await sendMutation.mutateAsync(cert.id);
      if (res.rrn) toast.success(`Registered with MoR (RRN: ${res.rrn})`);
      else toast.info(res.message || 'Queued for MoR');
    } catch (e) { toast.error(errorMessage(e)); }
  }

  async function handleRetry() {
    if (!cert) return;
    try {
      const res = await retryMutation.mutateAsync(cert.id);
      if (res.rrn) toast.success(`Registered with MoR (RRN: ${res.rrn})`);
      else toast.info(res.message || 'Queued for MoR');
    } catch (e) { toast.error(errorMessage(e)); }
  }

  async function handleCancel() {
    if (!cert || !cancelReason.trim()) return;
    try {
      await cancelMutation.mutateAsync({ id: cert.id, reason: cancelReason.trim() });
      toast.success('Certificate cancelled');
      setShowCancel(false);
    } catch (e) { toast.error(errorMessage(e)); }
  }

  async function handleDelete() {
    if (!cert) return;
    try {
      await deleteMutation.mutateAsync(cert.id);
      toast.success('Deleted');
      navigate('/invoicing/withholding-certificates', { replace: true });
    } catch (e) { toast.error(errorMessage(e)); }
  }

  useShortcuts([
    ...(cert?.state === 'draft' ? [{ keys: 'mod+s', description: 'Save', group: 'Withholding', run: () => { void handleSave(); } }] : []),
  ]);

  const isEditable = isNew || cert?.state === 'draft';

  if (!isNew && certQ.isLoading) {
    return <div className="flex justify-center py-16"><Loader2 className="animate-spin h-8 w-8 text-muted-foreground" /></div>;
  }
  if (!isNew && !cert) {
    return <div className="p-6 text-muted-foreground">Certificate not found.</div>;
  }

  return (
    <div className="space-y-6 p-6 max-w-4xl mx-auto">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" aria-label="Back to certificates"
          onClick={() => navigate('/invoicing/withholding-certificates')}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <PageHeader
          title={isNew ? 'New Withholding Certificate' : (cert?.certificate_number ?? 'Certificate')}
          description={isNew ? 'Enter the IRN on the supplier\'s invoice: MoR gives the invoice, and the withholding receipt is registered against it' : undefined}
        />
        {cert && (
          <div className="flex gap-2 ml-auto">
            <Badge variant="outline" className={STATE_STYLE[cert.state]}>{CERT_STATE_LABELS[cert.state]}</Badge>
            {cert.eims_status !== 'draft' && (
              <Badge variant="outline" className={EIMS_STYLE[cert.eims_status]}>{CERT_EIMS_LABELS[cert.eims_status]}</Badge>
            )}
          </div>
        )}
      </div>

      {/* MoR error banner */}
      {cert?.eims_error_message && (
        <div className="rounded-md border border-destructive/50 bg-destructive/5 p-4 text-sm text-destructive">
          <strong>MoR:</strong> {cert.eims_error_message}
          {cert.eims_error_code && <span className="ml-2 opacity-60">({cert.eims_error_code})</span>}
        </div>
      )}

      {/* RRN and QR for registered certificates */}
      {cert?.rrn && (
        <Card className="border-success/20 bg-success-surface">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-success-foreground">MoR Registration</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 sm:grid-cols-2">
            <div>
              <Label className="text-xs text-success-foreground/80">Receipt Reference Number (RRN)</Label>
              <p className="break-all font-mono text-lg font-semibold text-foreground">{cert.rrn}</p>
            </div>
            {cert.qr_code && (
              <div>
                <Label className="text-xs text-success-foreground/80">MoR QR</Label>
                <MorQr value={cert.qr_code} fallback={cert.rrn} size={120} style={{ marginTop: 4 }} />
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        {/* Vendor & Bill info */}
        <Card>
          <CardHeader><CardTitle className="text-sm">Vendor & Bill</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {isNew && found && <MorInvoiceSummary inv={found.invoice} />}
            {isNew && found?.existing && (
              <p className="text-sm text-warning-foreground">
                Already withheld: <span className="cursor-pointer text-primary hover:underline" onClick={() => navigate(`/invoicing/withholding-certificates/${found.existing!.id}`)}>{found.existing.certificate_number}</span>
              </p>
            )}
            {isNew && found && !billIdParam && (
              <p className="text-xs text-muted-foreground">
                {found.bill ? <>Bill: <span className="cursor-pointer text-primary hover:underline" onClick={() => navigate(`/invoicing/bills/${found.bill!.id}`)}>{found.bill.name}</span></> : 'No posted bill in the ERP matches this invoice; the certificate is kept without one.'}
                {found.vendor ? ` · Vendor: ${found.vendor.name}` : ' · The seller is not a contact yet.'}
              </p>
            )}
            {!isNew && cert?.mor_invoice && <MorInvoiceSummary inv={cert.mor_invoice} checkedAt={cert.invoice_verified_at ?? null} />}
            {(cert || bill) && (
              <div className="space-y-2 text-sm">
                <div className="flex justify-between"><span className="text-muted-foreground">Vendor</span><span>{cert?.vendor_name ?? bill?.vendor_name}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Vendor TIN</span><span className="font-mono">{cert?.vendor_tin ?? bill?.vendor_tin}</span></div>
                {(cert?.vendor_vat_number ?? bill?.vendor_vat_number) && (
                  <div className="flex justify-between"><span className="text-muted-foreground">VAT Number</span><span>{cert?.vendor_vat_number ?? bill?.vendor_vat_number}</span></div>
                )}
                <div className="flex justify-between"><span className="text-muted-foreground">Bill</span>
                  <span className="cursor-pointer text-primary hover:underline"
                    onClick={() => navigate(`/invoicing/bills/${cert?.vendor_bill_id ?? billIdParam}`)}>
                    {cert?.bill?.name ?? bill?.name ?? '—'}
                  </span>
                </div>
                <div className="flex justify-between"><span className="text-muted-foreground">Bill total</span>
                  <span>{money(cert?.bill?.amount_total ?? bill?.amount_total)}</span>
                </div>
              </div>
            )}
            {isNew && !billIdParam && !found && (
              <p className="text-sm text-muted-foreground">
                Enter the supplier's invoice IRN and click Get from MoR: the seller, the invoice and its amounts come from MoR. You can also start from a vendor bill (Withholding on the bill).
              </p>
            )}
          </CardContent>
        </Card>

        {/* Withholding details */}
        <Card>
          <CardHeader><CardTitle className="text-sm">Withholding Details</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label htmlFor="wh-irn">Seller's Invoice IRN *</Label>
              <div className="flex gap-2">
                <Input id="wh-irn" value={invoiceIrn} onChange={(e) => { setInvoiceIrn(e.target.value); if (isNew) setFound(null); }} disabled={!isEditable}
                  className="font-mono text-xs" placeholder="The IRN printed on the supplier's invoice"
                  onKeyDown={(e) => { if (e.key === 'Enter' && isNew) { e.preventDefault(); void handleLookup(); } }} />
                {isNew && (
                  <Button type="button" variant="outline" onClick={() => void handleLookup()} disabled={lookup.isPending || !invoiceIrn.trim()}>
                    {lookup.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Search className="mr-1 h-4 w-4" />} Get from MoR
                  </Button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Withholding Type</Label>
                <Select value={withholdType} onValueChange={setWithholdType} disabled={!isEditable}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent className="z-[1100]">
                    <SelectItem value="TWHT">TWHT — 3% income</SelectItem>
                    <SelectItem value="WTHOT">WTHOT — 3% income</SelectItem>
                    <SelectItem value="WHOP2">WHOP2 — 2%</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Rate %</Label>
                <Input type="number" value={withholdRate} onChange={(e) => setWithholdRate(Number(e.target.value))} disabled={!isEditable} min={0} max={100} step={0.01} />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Pre-tax Amount</Label>
                <Input type="number" value={preTaxAmount} onChange={(e) => setPreTaxAmount(Number(e.target.value))} disabled={!isEditable} min={0} step={0.01} />
              </div>
              <div>
                <Label>Withholding Amount</Label>
                <Input type="number" value={withholdingAmount} onChange={(e) => setWithholdingAmount(Number(e.target.value))} disabled={!isEditable} min={0} step={0.01}
                  className="font-semibold" />
              </div>
            </div>

            <div>
              <Label>Certificate Date</Label>
              <DateInput value={certDate} onChange={(e) => setCertDate(e.target.value)} disabled={!isEditable} />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Additional fields */}
      <Card>
        <CardHeader><CardTitle className="text-sm">Additional Information</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>Reason</Label>
              <Input value={reason} onChange={(e) => setReason(e.target.value)} disabled={!isEditable} />
            </div>
            <div>
              <Label>Manual Receipt Number</Label>
              <Input value={manualReceipt} onChange={(e) => setManualReceipt(e.target.value)} disabled={!isEditable}
                placeholder="If a manual receipt was issued" />
            </div>
          </div>
          <div>
            <Label>Notes</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} disabled={!isEditable} rows={3} />
          </div>
        </CardContent>
      </Card>

      {/* Action buttons */}
      <div className="flex flex-wrap gap-2 justify-end sticky bottom-0 bg-background py-3 border-t">
        {isEditable && (
          <Button variant={isNew ? 'outline' : 'default'} onClick={() => void handleSave()} disabled={saving} title={shortcutHint('Save', 'Ctrl+S')}>
            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Check className="mr-2 h-4 w-4" />}
            {isNew ? 'Create draft' : 'Save'}
          </Button>
        )}
        {isNew && hasPermission('send_withholding_certificates') && (
          <Button onClick={() => void handleSave(true)} disabled={saving || sendMutation.isPending || !found || !!found.existing}
            title="Create, confirm and register the withholding receipt with MoR">
            {sendMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
            Create and send to MoR
          </Button>
        )}
        {actions.includes('confirm') && (
          <Button variant="secondary" onClick={handleConfirm} disabled={confirmMutation.isPending}>
            <Check className="mr-2 h-4 w-4" /> Confirm
          </Button>
        )}
        {actions.includes('send') && (
          <Button onClick={handleSend} disabled={sendMutation.isPending}>
            {sendMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
            Send to MoR
          </Button>
        )}
        {actions.includes('retry') && (
          <Button onClick={handleRetry} disabled={retryMutation.isPending}>
            {retryMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
            Retry MoR
          </Button>
        )}
        {actions.includes('cancel') && (
          <Button variant="outline" onClick={() => setShowCancel(true)}>
            <X className="mr-2 h-4 w-4" /> Cancel
          </Button>
        )}
        {actions.includes('delete') && (
          <Button variant="destructive" onClick={handleDelete} disabled={deleteMutation.isPending}>
            <Trash2 className="mr-2 h-4 w-4" /> Delete
          </Button>
        )}
      </div>

      {/* Cancel dialog */}
      <Dialog open={showCancel} onOpenChange={setShowCancel}>
        <DialogContent className="z-[110]">
          <DialogHeader><DialogTitle>Cancel Certificate</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <Label>Reason</Label>
            <Input value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Why is this certificate being cancelled?" autoFocus />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCancel(false)}>Keep</Button>
            <Button variant="destructive" onClick={handleCancel} disabled={!cancelReason.trim() || cancelMutation.isPending}>
              {cancelMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Cancel Certificate
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** The supplier's invoice as MoR holds it. */
function MorInvoiceSummary({ inv, checkedAt }: { inv: MorVendorInvoice; checkedAt?: string | null }) {
  return (
    <div className="space-y-2 rounded-md border bg-muted/30 p-3 text-sm">
      <div className="flex items-center gap-2 text-xs font-medium text-success-foreground">
        <ShieldCheck className="h-4 w-4" /> Registered at MoR{checkedAt ? ` · checked ${new Date(checkedAt).toLocaleString()}` : ''}
      </div>
      <div className="flex justify-between"><span className="text-muted-foreground">Seller</span><span className="text-right">{inv.seller.legal_name ?? '—'}</span></div>
      <div className="flex justify-between"><span className="text-muted-foreground">Seller TIN</span><span className="font-mono">{inv.seller.tin}</span></div>
      <div className="flex justify-between"><span className="text-muted-foreground">Invoice</span><span>{inv.document_type} {inv.document_number}{inv.document_date ? ` · ${inv.document_date}` : ''}</span></div>
      <div className="flex justify-between"><span className="text-muted-foreground">Pre-tax</span><span className="tabular-nums">{money(inv.pre_tax)} {inv.currency}</span></div>
      <div className="flex justify-between"><span className="text-muted-foreground">VAT</span><span className="tabular-nums">{money(inv.tax)}</span></div>
      <div className="flex justify-between font-medium"><span>Total</span><span className="tabular-nums">{money(inv.total)} {inv.currency}</span></div>
      {inv.lines.length > 0 && (
        <ul className="space-y-0.5 border-t pt-2 text-xs text-muted-foreground">
          {inv.lines.slice(0, 8).map((l) => (
            <li key={l.line} className="flex justify-between gap-2"><span className="truncate">{l.quantity} × {l.description ?? '—'}</span><span className="tabular-nums">{money(l.total)}</span></li>
          ))}
          {inv.lines.length > 8 && <li>… {inv.lines.length - 8} more lines</li>}
        </ul>
      )}
    </div>
  );
}
