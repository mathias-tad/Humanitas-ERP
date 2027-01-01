import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { API_BASE_URL } from '@/config/api.config';
import { getAuthHeaders } from '@/context/AuthContext';
import { scopeKey, toQueryString } from '@/hooks/useProducts';

// ── INSA certificates (E-invoicing settings -> Certificates) ──────────────────────────
export type CertificateStatus = 'pending' | 'active' | 'backup' | 'retired';
export type InsaRequestType = 'new' | 'renewal' | 'revocation';

export const INSA_REQUEST_LABELS: Record<InsaRequestType, string> = {
  new: 'New Certificate', renewal: 'Certificate Renewal', revocation: 'Certificate Revocation',
};
export const CERTIFICATE_STATUS_LABELS: Record<CertificateStatus, string> = {
  pending: 'Waiting for INSA', active: 'In use', backup: 'Backup', retired: 'Retired',
};

export interface EimsCertificate {
  id: string; status: CertificateStatus; origin: 'generated' | 'entered'; key_bits: number | null; csr_pem: string | null;
  subject_tin: string | null; subject_system: string | null; subject_org: string | null; subject_unit: string | null; contact_email: string | null;
  request_type: InsaRequestType; certificate_subject: string | null; certificate_issuer: string | null; certificate_serial: string | null;
  fingerprint_sha256: string | null; valid_from: string | null; expires_at: string | null; installed_at: string | null; activated_at: string | null;
  retired_at: string | null; note: string | null; created_at: string;
  has_key: boolean; has_passphrase: boolean; days_left: number | null; expired: boolean; checks?: string[]; notes?: string[];
}

export interface InsaRequestRow {
  id: string; certificate_id: string; request_type: InsaRequestType; status: 'sent' | 'prepared' | 'failed'; sent_to: string; sent_from: string | null;
  subject: string | null; error: string | null; created_at: string;
}

export interface CertificatesOverview {
  request_details: {
    tin: string | null; system_number: string | null; system_type: string | null; organization: string | null; department: string | null;
    contact_name: string | null; contact_email: string | null; contact_phone: string | null; contact_address: string | null;
    software_supplier: string | null; insa_email: string;
  };
  sender: { address: string; configured: boolean; matches_contact: boolean };
  certificates: EimsCertificate[];
  requests: InsaRequestRow[];
}

export interface GenerateRequestBody {
  request_type: 'new' | 'renewal'; organization?: string; department?: string; contact_name: string; contact_email: string;
  contact_phone: string; contact_address?: string; software_supplier?: string; insa_email?: string;
}

export interface InsaSendResult {
  request: InsaRequestRow; sent: boolean; reason: string | null; to: string; from: string; subject: string; text: string; attachments: string[];
}

const BASE = '/invoicing/e-invoicing/certificates';

export function useEimsCertificates(enabled = true) {
  return useQuery({ queryKey: ['invoicing', 'eims-certificates', ...scopeKey()], queryFn: () => api.get<CertificatesOverview>(BASE), enabled });
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ['invoicing', 'eims-certificates'] });
    void qc.invalidateQueries({ queryKey: ['invoicing', 'eims'] });
    void qc.invalidateQueries({ queryKey: ['invoicing', 'eims-log'] });
  };
}

export function useGenerateCertificateRequest() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (b: GenerateRequestBody) => api.post<EimsCertificate>(`${BASE}/generate`, b), onSuccess: invalidate });
}

export function useSendToInsa() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, request_type }: { id: string; request_type?: InsaRequestType }) => api.post<InsaSendResult>(`${BASE}/${id}/send-to-insa`, { request_type }),
    onSuccess: invalidate,
  });
}

export function useInstallCertificate() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, certificate_pem }: { id: string; certificate_pem: string }) => api.post<EimsCertificate>(`${BASE}/${id}/install`, { certificate_pem }),
    onSuccess: invalidate,
  });
}

export function useActivateCertificate() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => api.post<EimsCertificate>(`${BASE}/${id}/activate`, {}), onSuccess: invalidate });
}

export async function download(path: string, fallbackName: string): Promise<void> {
  const res = await fetch(`${API_BASE_URL}${path}`, { headers: getAuthHeaders(), credentials: 'include' });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || `Download failed (${res.status})`);
  const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? fallbackName;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/** The e-invoicing log as CSV or Excel, with the same filters (at most 5000 rows). */
export const downloadEimsLog = (format: 'csv' | 'xlsx', f: EimsLogFilters) => {
  const { page: _p, limit: _l, ...rest } = f;
  return download(`/invoicing/e-invoicing/log/export.${format}${toQueryString({ ...rest })}`, `e-invoicing-log.${format}`);
};

export const downloadCsr = (id: string) => download(`${BASE}/${id}/request.csr`, 'request.csr');
export const downloadRequestForm = (id: string, type?: InsaRequestType) =>
  download(`${BASE}/${id}/request-form.pdf${toQueryString({ request_type: type })}`, 'Request_Form.pdf');

// ── Accounting -> E-invoicing log ─────────────────────────────────────────────────────
export interface EimsLogRow {
  id: string; action: string; endpoint: string | null; invoice_id: string | null; payment_id: string | null; http_status: number | null;
  mor_status: string | null; mor_code: string | null; success: boolean; message: string | null; duration_ms: number | null; user_id: string | null;
  created_at: string; invoice_name: string | null; invoice_type: string | null; irn: string | null; customer_name: string | null;
  payment_name: string | null; rrn: string | null; buyer_name: string | null; buyer_tin: string | null; document_type: string | null; document_name: string | null;
  user_name: string | null; has_request: boolean; has_response: boolean;
}
export interface EimsLogEntry extends EimsLogRow { request: unknown; response: unknown }
export interface EimsLogFilters { action?: string; result?: 'ok' | 'failed'; document_type?: string; from?: string; to?: string; search?: string; page?: number; limit?: number }

/** Document types in the log. */
export const EIMS_DOCUMENT_LABELS: Record<string, string> = {
  INV: 'Invoice', CRE: 'Credit note', DEB: 'Debit note', RCT: 'Sales receipt', WHT: 'Withholding receipt', CERT: 'INSA certificate', OTHER: 'Other (sign-in, settings)',
};

/** What each logged exchange is, in words. */
export const EIMS_ACTION_LABELS: Record<string, string> = {
  register: 'Invoice / note registration', receipt: 'Sales receipt', withholding: 'Withholding receipt', cancel: 'Cancellation',
  bulk_register: 'Bulk registration', bulk_cancel: 'Bulk cancellation', verify: 'Verify IRN', login: 'Sign-in', test_connection: 'Connection test',
  settings_changed: 'Settings changed', credential_code_sent: 'Code sent for credentials', credential_code_wrong: 'Wrong credential code', onboarding_locked: 'Onboarding locked', onboarding_reopened: 'Onboarding re-opened',
  csr_generated: 'Key and CSR generated', insa_request: 'Request to INSA', certificate_installed: 'Certificate installed',
  certificate_switched: 'Certificate switched',
  code_added: 'MoR code added', code_changed: 'MoR code changed',
  system_added: 'Source system added', system_changed: 'Source system changed', branch_settings_changed: 'Branch details changed',
};
export const eimsActionLabel = (a: string) => EIMS_ACTION_LABELS[a] ?? a.replace(/_/g, ' ');

export function useEimsLog(f: EimsLogFilters, enabled = true) {
  return useQuery({
    queryKey: ['invoicing', 'eims-log', ...scopeKey(), f],
    queryFn: () => api.get<{ data: EimsLogRow[]; meta: { page: number; limit: number; total: number }; actions: { action: string; n: number }[]; document_types?: { document_type: string; n: number }[] }>(
      `/invoicing/e-invoicing/log${toQueryString({ ...f })}`),
    enabled,
  });
}

export function useEimsLogEntry(id: string | null) {
  return useQuery({
    queryKey: ['invoicing', 'eims-log-entry', ...scopeKey(), id ?? ''],
    queryFn: () => api.get<EimsLogEntry>(`/invoicing/e-invoicing/log/${id}`),
    enabled: !!id,
  });
}
