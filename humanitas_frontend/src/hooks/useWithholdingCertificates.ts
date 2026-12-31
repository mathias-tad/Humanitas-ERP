import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { scopeKey, toQueryString } from '@/hooks/useProducts';
import { useInfiniteList } from '@/components/platform/InfiniteList';

// ── Types ────────────────────────────────────────────────────────────────────────────

export type CertState = 'draft' | 'confirmed' | 'sent' | 'cancelled';
export type CertEimsStatus = 'draft' | 'ready' | 'pending' | 'queued' | 'registered' | 'refused' | 'failed';

export const CERT_STATE_LABELS: Record<CertState, string> = {
  draft: 'Draft', confirmed: 'Confirmed', sent: 'Sent to MoR', cancelled: 'Cancelled',
};

export const CERT_EIMS_LABELS: Record<CertEimsStatus, string> = {
  draft: 'Not sent', ready: 'Ready', pending: 'Sending…', queued: 'Queued',
  registered: 'Registered', refused: 'Refused', failed: 'Failed',
};

export const WITHHOLD_TYPES = ['TWHT', 'WTHOT', 'WHOP2'] as const;
export const WITHHOLD_TYPE_LABELS: Record<string, string> = {
  TWHT: '3% income withholding', WTHOT: '3% income withholding', WHOP2: '2% withholding',
};

export interface CertRow {
  id: string;
  certificate_number: string | null;
  vendor_bill_id: string | null;
  bill_name: string | null;
  vendor_id: string | null;
  vendor_name: string | null;
  vendor_tin: string | null;
  invoice_irn: string | null;
  withhold_type: string;
  withhold_rate: number;
  pre_tax_amount: string | number;
  withholding_amount: string | number;
  state: CertState;
  eims_status: CertEimsStatus;
  rrn: string | null;
  qr_code: string | null;
  certificate_date: string;
  created_at: string;
}

export interface CertDetail extends CertRow {
  /** The tenant has the E-invoicing (MoR EIMS) module (sending to MoR needs it). */
  einvoicing_subscribed?: boolean;
  bill_payment_id: string | null;
  vendor_vat_number: string | null;
  vendor_region: string | null;
  vendor_city: string | null;
  receipt_counter: number | null;
  eims_error_code: string | null;
  eims_error_message: string | null;
  eims_registered_at: string | null;
  currency: string;
  exchange_rate: number;
  reason: string | null;
  manual_receipt_number: string | null;
  notes: string | null;
  company_id: string | null;
  branch_id: string | null;
  created_by: string | null;
  updated_by: string | null;
  updated_at: string;
  /** What MoR returned for the supplier's invoice, when it was checked there. */
  mor_invoice?: MorVendorInvoice | null;
  invoice_verified_at?: string | null;
  invoice_document_number?: string | null;
  bill: {
    id: string;
    name: string;
    vendor_reference: string | null;
    amount_total: string | number;
    amount_withholding: string | number;
  } | null;
}

export interface CertInput {
  /** Optional when e-invoicing is on: the bill is found from the IRN at MoR. */
  vendor_bill_id?: string;
  invoice_irn: string;
  bill_payment_id?: string;
  withhold_type?: string;
  withhold_rate?: number;
  pre_tax_amount?: number;
  withholding_amount?: number;
  reason?: string;
  manual_receipt_number?: string;
  certificate_date?: string;
  notes?: string;
}

/** The supplier's invoice as MoR holds it (/v1/verify). */
export interface MorVendorInvoice {
  registered: boolean; message: string; irn: string | null;
  document_type: string | null; document_number: string | null; document_date: string | null; transaction_type: string | null;
  seller: { tin: string | null; vat_number: string | null; legal_name: string | null; sub_tin: string | null; region: string | null; city: string | null; phone: string | null; email: string | null };
  buyer_tin: string | null; buyer_name: string | null;
  lines: { line: number; description: string | null; quantity: number; unit_price: number; pre_tax: number; tax: number; total: number; tax_code: string | null }[];
  total: number; tax: number; excise: number; pre_tax: number; currency: string; exchange_rate: number | null;
}
export interface IrnLookup {
  invoice: MorVendorInvoice;
  vendor: { id: string; name: string; tin: string | null } | null;
  bill: { id: string; name: string; state: string; amount_untaxed: string | number; amount_total: string | number } | null;
  existing: { id: string; certificate_number: string | null } | null;
  suggested: { withhold_type: string; withhold_rate: number; pre_tax_amount: number; withholding_amount: number; currency: string; exchange_rate: number | null };
}

export interface CertUpdateInput {
  invoice_irn?: string;
  withhold_type?: string;
  withhold_rate?: number;
  pre_tax_amount?: number;
  withholding_amount?: number;
  reason?: string;
  manual_receipt_number?: string;
  certificate_date?: string;
  notes?: string;
}

export type CertTab = 'all' | 'draft' | 'confirmed' | 'sent' | 'registered' | 'cancelled';
export interface CertFilters { tab: CertTab; search?: string; vendor_id?: string }

function tabQuery(f: CertFilters): Record<string, string | undefined> {
  return {
    search: f.search || undefined,
    vendor_id: f.vendor_id,
    ...(f.tab === 'draft' ? { state: 'draft' } : f.tab === 'confirmed' ? { state: 'confirmed' } : f.tab === 'sent' ? { state: 'sent' }
      : f.tab === 'registered' ? { eims_status: 'registered' } : f.tab === 'cancelled' ? { state: 'cancelled' } : {}),
  };
}

// ── Queries ────────────────────────────────────────────────────────────────────────────

const keys = {
  all: ['withholding-certs'] as const,
  list: (f: CertFilters) => ['withholding-certs', 'list', ...scopeKey(), f] as const,
  one: (id: string) => ['withholding-certs', 'one', ...scopeKey(), id] as const,
  forBill: (billId: string) => ['withholding-certs', 'for-bill', ...scopeKey(), billId] as const,
};

export function useInfiniteCerts(filters: CertFilters) {
  return useInfiniteList<CertRow>(keys.list(filters), (page, limit) =>
    api.get(`/invoicing/withholding-certificates${toQueryString({ ...tabQuery(filters), page, limit })}`));
}

export function useCert(id: string | undefined) {
  return useQuery({ queryKey: keys.one(id ?? ''), queryFn: () => api.get<CertDetail>(`/invoicing/withholding-certificates/${id}`), enabled: !!id });
}

export function useCertsForBill(billId: string | undefined) {
  return useQuery({
    queryKey: keys.forBill(billId ?? ''),
    queryFn: () => api.get<CertRow[]>(`/invoicing/withholding-certificates/for-bill/${billId}`),
    enabled: !!billId,
  });
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => Promise.all([qc.invalidateQueries({ queryKey: keys.all }), qc.invalidateQueries({ queryKey: ['vendor-bills'] })]);
}

export function useCreateCert() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: CertInput) => api.post<CertDetail>('/invoicing/withholding-certificates', input),
    onSuccess: invalidate,
  });
}

/** Ask MoR for the supplier's invoice by its IRN (checked: issued to this company, not withheld yet). */
export function useLookupIrn() {
  return useMutation({ mutationFn: (irn: string) => api.post<IrnLookup>('/invoicing/withholding-certificates/lookup', { irn }) });
}

export function useUpdateCert() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: CertUpdateInput }) =>
      api.patch<CertDetail>(`/invoicing/withholding-certificates/${id}`, input),
    onSuccess: invalidate,
  });
}

export function useDeleteCert() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/invoicing/withholding-certificates/${id}`),
    onSuccess: invalidate,
  });
}

export function useConfirmCert() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, invoice_irn }: { id: string; invoice_irn?: string }) =>
      api.post<CertDetail>(`/invoicing/withholding-certificates/${id}/confirm`, { invoice_irn }),
    onSuccess: invalidate,
  });
}

export function useSendCert() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api.post<{ status: string; rrn: string | null; message: string | null }>(
      `/invoicing/withholding-certificates/${id}/send`, {}),
    onSuccess: invalidate,
  });
}

export function useRetryCert() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api.post<{ status: string; rrn: string | null; message: string | null }>(
      `/invoicing/withholding-certificates/${id}/retry`, {}),
    onSuccess: invalidate,
  });
}

export function useCancelCert() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      api.post<CertDetail>(`/invoicing/withholding-certificates/${id}/cancel`, { reason }),
    onSuccess: invalidate,
  });
}

/** Actions available for a certificate given its state and the user's permissions. */
export function certActions(cert: Pick<CertDetail, 'state' | 'eims_status' | 'rrn'> & Partial<Pick<CertDetail, 'einvoicing_subscribed'>>, can: (p: string) => boolean): string[] {
  const out: string[] = [];
  const mor = cert.einvoicing_subscribed !== false;
  if (cert.state === 'draft') {
    if (can('edit_withholding_certificates')) out.push('edit');
    if (can('confirm_withholding_certificates')) out.push('confirm');
    if (can('delete_withholding_certificates')) out.push('delete');
  }
  if (cert.state === 'confirmed' && !cert.rrn) {
    if (mor && can('send_withholding_certificates')) out.push('send');
    if (can('cancel_withholding_certificates')) out.push('cancel');
  }
  if (cert.state === 'sent' && !cert.rrn) {
    if (mor && ['refused', 'failed', 'queued'].includes(cert.eims_status) && can('send_withholding_certificates')) out.push('retry');
    if (can('cancel_withholding_certificates')) out.push('cancel');
  }
  return out;
}
