import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { API_BASE_URL } from '@/config/api.config';
import { scopeKey, toQueryString } from '@/hooks/useProducts';
import type { InvoicePrint, PaymentPrint } from '@/hooks/useInvoicing';

// ── Settings -> SMS (the default gateway, and a company's or branch's own) ─────────────
export type SmsProvider = 'afromessage' | 'geezsms' | 'twilio' | 'http';

export interface SmsSettings {
  enabled: boolean; provider: SmsProvider; provider_label: string; providers: { value: SmsProvider; label: string }[];
  has_token: boolean; sender: string | null; identifier: string | null; account_sid: string | null; api_url: string | null;
  http_method: 'GET' | 'POST' | null; auth_header: string | null; body_template: string | null; callback_url: string | null;
  daily_limit: number; sent_today: number; problem: string | null; ready: boolean; encryption_available: boolean; updated_at: string | null;
  /** Which gateway this is; `own` false = the company/branch has none yet and uses `uses`. */
  scope?: { level: SmsLevel; company_id: string | null; branch_id: string | null; company_name: string | null; branch_name: string | null };
  own?: boolean;
  uses?: (SmsGatewaySummary & { level: SmsLevel; label: string }) | null;
}
export type SmsLevel = 'default' | 'company' | 'branch';
export interface SmsGatewaySummary { provider: SmsProvider; provider_label: string; sender: string | null; enabled: boolean; ready: boolean; problem: string | null }
/** Which gateway a call is about: none = the default. */
export interface SmsScopeParam { company_id?: string; branch_id?: string }
export interface SmsScopeBranch { id: string; name: string; company_id: string | null; own: boolean; uses: SmsLevel; gateway: SmsGatewaySummary | null }
export interface SmsScopes {
  default: SmsGatewaySummary | null; can_edit_default: boolean;
  companies: { id: string; name: string; own: boolean; uses: SmsLevel; gateway: SmsGatewaySummary | null; branches: SmsScopeBranch[] }[];
  branches: SmsScopeBranch[];
}
export type SaveSms = Partial<Omit<SmsSettings, 'providers' | 'provider_label' | 'has_token' | 'sent_today' | 'problem' | 'ready' | 'encryption_available' | 'updated_at' | 'scope' | 'own' | 'uses'>> & {
  token?: string; clear_token?: boolean;
};
export interface SmsMessage {
  id: string; created_at: string; to_phone: string; body: string; segments: number; encoding: string | null; purpose: string;
  status: 'sent' | 'failed' | 'skipped'; provider: string | null; provider_message_id: string | null; http_status: number | null; error: string | null;
  duration_ms: number | null; user_name: string | null; company_name?: string | null; branch_name?: string | null;
}
export interface SmsSendResult { status: 'sent' | 'failed' | 'skipped'; to: string | null; error: string | null; messageId: string | null; segments: number }

const smsKey = (scope: SmsScopeParam = {}) => ['settings', 'sms', scope.company_id ?? null, scope.branch_id ?? null];
export function useSmsSettings(scope: SmsScopeParam = {}) {
  return useQuery({ queryKey: smsKey(scope), queryFn: () => api.get<SmsSettings>(`/settings/sms${toQueryString({ ...scope })}`) });
}
/** Every company and branch with the gateway it uses. */
export function useSmsScopes() {
  return useQuery({ queryKey: ['settings', 'sms-scopes'], queryFn: () => api.get<SmsScopes>('/settings/sms/scopes') });
}
export function useSaveSmsSettings(scope: SmsScopeParam = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: SaveSms) => api.put<SmsSettings>(`/settings/sms${toQueryString({ ...scope })}`, b),
    onSuccess: (d) => { qc.setQueryData(smsKey(scope), d); void qc.invalidateQueries({ queryKey: ['settings', 'sms-scopes'] }); },
  });
}
/** A company or branch goes back to the gateway above it. */
export function useClearSmsSettings(scope: SmsScopeParam = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.delete<SmsSettings>(`/settings/sms${toQueryString({ ...scope })}`),
    onSuccess: (d) => { qc.setQueryData(smsKey(scope), d); void qc.invalidateQueries({ queryKey: ['settings', 'sms-scopes'] }); },
  });
}
export function useTestSms(scope: SmsScopeParam = {}) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (to: string) => api.post<SmsSendResult>(`/settings/sms/test${toQueryString({ ...scope })}`, { to }), onSuccess: () => { void qc.invalidateQueries({ queryKey: ['settings', 'sms-log'] }); } });
}
export function useSmsLog(f: { status?: string; purpose?: string; search?: string; page?: number; company_id?: string; branch_id?: string }) {
  return useQuery({
    queryKey: ['settings', 'sms-log', f],
    queryFn: () => api.get<{ data: SmsMessage[]; meta: { page: number; limit: number; total: number } }>(`/settings/sms/log${toQueryString({ ...f, limit: 25 })}`),
  });
}

/** How many SMS a text costs (GSM-7 160/153, Amharic UCS-2 70/67), as the server counts it. */
export function smsSegments(text: string): { segments: number; length: number; unicode: boolean } {
  const unicode = /[^\x20-\x7E\n\r£¥èéùìòÇØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ¡ÄÖÑÜ§¿äöñüà€]/.test(text);
  const length = [...text].length;
  const one = unicode ? 70 : 160;
  const many = unicode ? 67 : 153;
  return { segments: length <= one ? 1 : Math.ceil(length / many), length, unicode };
}

// ── Settings -> Customer messages ─────────────────────────────────────────────────────
export type CustomerEvent = 'pos_sale' | 'invoice_posted' | 'credit_note_posted' | 'debit_note_posted' | 'payment_received' | 'einvoice_cancelled' | 'payment_reminder';
export interface EventRow { event: CustomerEvent; label: string; when: string; default_sms_text: string; email: boolean; sms: boolean; sms_text: string }
export interface CustomerMessageSettings {
  auto_send: boolean; auto_send_since: string | null; link_days: number | null; sms_ready: boolean; email_ready: boolean; placeholders: string[]; events: EventRow[];
}
export interface CustomerMessage {
  id: string; created_at: string; event: CustomerEvent; channel: 'email' | 'sms'; trigger: 'auto' | 'manual'; recipient: string; customer_name: string | null;
  invoice_id: string | null; payment_id: string | null; document_name: string | null; subject: string | null; body: string | null;
  status: 'sent' | 'failed' | 'skipped'; error: string | null; user_name: string | null;
}

export function useCustomerMessageSettings() {
  return useQuery({ queryKey: ['invoicing', 'customer-messages', 'settings', ...scopeKey()], queryFn: () => api.get<CustomerMessageSettings>('/invoicing/customer-messages/settings') });
}
export function useSaveCustomerMessageSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: { auto_send?: boolean; link_days?: number | null; events?: Partial<Record<CustomerEvent, Partial<Pick<EventRow, 'email' | 'sms' | 'sms_text'>>>> }) =>
      api.put<CustomerMessageSettings>('/invoicing/customer-messages/settings', b),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['invoicing', 'customer-messages'] }); },
  });
}
export function useCustomerMessageLog(f: { event?: string; channel?: string; status?: string; search?: string; page?: number }) {
  return useQuery({
    queryKey: ['invoicing', 'customer-messages', 'log', ...scopeKey(), f],
    queryFn: () => api.get<{ data: CustomerMessage[]; meta: { page: number; limit: number; total: number } }>(`/invoicing/customer-messages${toQueryString({ ...f, limit: 25 })}`),
  });
}

// ── Sharing a document ────────────────────────────────────────────────────────────────
export type DocKind = 'invoice' | 'payment';
export interface DocumentLink { id: string; kind: DocKind; url: string | null; expires_at: string | null; revoked_at: string | null; views: number; last_viewed_at: string | null; created_at: string }
export interface Sharing {
  links: DocumentLink[];
  messages: Pick<CustomerMessage, 'id' | 'event' | 'channel' | 'trigger' | 'recipient' | 'status' | 'error' | 'created_at' | 'user_name'>[];
  recipients: { email: string | null; phone: string | null };
}
export interface SendResult { event: CustomerEvent; url: string; results: { channel: 'email' | 'sms'; status: string; recipient: string | null; error: string | null }[] }

const base = (kind: DocKind) => (kind === 'invoice' ? '/invoicing/invoices' : '/invoicing/payments');

export function useSharing(kind: DocKind, id: string | null) {
  return useQuery({ queryKey: ['invoicing', 'sharing', kind, id ?? ''], queryFn: () => api.get<Sharing>(`${base(kind)}/${id}/sharing`), enabled: !!id });
}
function useInvalidateSharing(kind: DocKind) {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ['invoicing', 'sharing', kind] });
    void qc.invalidateQueries({ queryKey: ['invoicing', 'customer-messages', 'log'] });
  };
}
export function useShareLink(kind: DocKind) {
  const done = useInvalidateSharing(kind);
  return useMutation({ mutationFn: (id: string) => api.post<DocumentLink>(`${base(kind)}/${id}/link`, {}), onSuccess: done });
}
export function useSendToCustomer(kind: DocKind) {
  const done = useInvalidateSharing(kind);
  return useMutation({
    mutationFn: ({ id, ...b }: { id: string; email?: boolean; sms?: boolean; to_email?: string; to_phone?: string; sms_text?: string }) =>
      api.post<SendResult>(`${base(kind)}/${id}/send-to-customer`, b),
    onSuccess: done,
  });
}
export function useRevokeLink(kind: DocKind) {
  const done = useInvalidateSharing(kind);
  return useMutation({ mutationFn: (linkId: string) => api.post<DocumentLink>(`/invoicing/document-links/${linkId}/revoke`, {}), onSuccess: done });
}

// ── The public page (no sign-in) ──────────────────────────────────────────────────────
export type PublicDocument =
  | { kind: 'invoice'; expires_at: string | null; document: InvoicePrint }
  | { kind: 'payment'; expires_at: string | null; document: PaymentPrint };

/** Fetches without the session (the page is opened by customers). */
export function usePublicDocument(tenant: string | undefined, token: string | undefined) {
  return useQuery({
    queryKey: ['public-document', tenant ?? '', token ?? ''],
    enabled: !!tenant && !!token,
    retry: false,
    queryFn: async () => {
      const res = await fetch(`${API_BASE_URL}/public/documents/${encodeURIComponent(tenant!)}/${encodeURIComponent(token!)}`, { credentials: 'omit' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof body?.message === 'string' ? body.message : 'This link does not open a document.');
      return body as PublicDocument;
    },
  });
}
