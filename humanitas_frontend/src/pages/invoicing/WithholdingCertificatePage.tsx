import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Check, Loader2, RefreshCw, Send, Trash2, X } from 'lucide-react';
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
  certActions, useCancelCert, useCert, useConfirmCert, useCreateCert, useDeleteCert, useRetryCert, useSendCert, useUpdateCert,
  type CertEimsStatus, type CertInput, type CertState, type CertUpdateInput,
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
  const isNew = id === 'new';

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

  async function handleSave() {
    if (isNew) {
      if (!billIdParam) { toast.error('Select a vendor bill'); return; }
      if (!invoiceIrn.trim()) { toast.error('The seller\'s MoR invoice IRN is required'); return; }
      const input: CertInput = {
        vendor_bill_id: billIdParam,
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
        toast.success(`Created ${created.certificate_number}`);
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
    ...(cert?.state === 'draft' ? [{ keys: 'mod+s', description: 'Save', group: 'Withholding', run: handleSave }] : []),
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
          description={isNew ? 'Create a 3% income withholding certificate for a B2B vendor bill' : undefined}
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
            {isNew && !billIdParam && (
              <p className="text-sm text-muted-foreground">
                Use <code>?bill_id=...</code> in the URL or create from the vendor bill page.
              </p>
            )}
          </CardContent>
        </Card>

        {/* Withholding details */}
        <Card>
          <CardHeader><CardTitle className="text-sm">Withholding Details</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label>Seller's Invoice IRN *</Label>
              <Input value={invoiceIrn} onChange={(e) => setInvoiceIrn(e.target.value)} disabled={!isEditable}
                placeholder="The vendor's MoR-registered invoice reference" />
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
          <Button onClick={handleSave} disabled={saving} title={shortcutHint('Save', 'Ctrl+S')}>
            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Check className="mr-2 h-4 w-4" />}
            {isNew ? 'Create' : 'Save'}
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
