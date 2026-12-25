import * as crypto from 'crypto';

/**
 * Customer messages (Settings -> Customer messages): which events tell the customer, by email
 * and/or SMS, what the SMS says, and the public document links they carry. Pure, so it is tested
 * without a database.
 */
export const CUSTOMER_EVENTS = [
  'pos_sale', 'invoice_posted', 'credit_note_posted', 'debit_note_posted', 'payment_received', 'einvoice_cancelled', 'payment_reminder',
] as const;
export type CustomerEvent = (typeof CUSTOMER_EVENTS)[number];

export interface EventSetting { email: boolean; sms: boolean; sms_text: string }

export const EVENT_INFO: Record<CustomerEvent, { label: string; when: string; email: boolean; sms: boolean; sms_text: string }> = {
  pos_sale: {
    label: 'POS sale', when: 'A POS sale where the cashier typed the customer\'s phone: one SMS once MoR registered the invoice and its receipt (the invoice alone after 5 minutes if the receipt is held up, then the receipt).',
    email: true, sms: true,
    sms_text: '{company}: thank you for your purchase ({origin}, {amount} {currency}). Invoice and receipt: {link}',
  },
  invoice_posted: {
    label: 'Invoice', when: 'An invoice is posted (with e-invoicing: once MoR has registered it, so the link shows the IRN and QR).',
    email: true, sms: true,
    sms_text: '{company}: invoice {number} for {amount} {currency}, due {due}. View and print: {link}',
  },
  credit_note_posted: {
    label: 'Credit note', when: 'A credit note is posted (registered at MoR when e-invoicing is on).',
    email: true, sms: true,
    sms_text: '{company}: credit note {number} of {amount} {currency} for {origin}. View and print: {link}',
  },
  debit_note_posted: {
    label: 'Debit note', when: 'A debit note is posted (registered at MoR when e-invoicing is on).',
    email: true, sms: true,
    sms_text: '{company}: debit note {number} of {amount} {currency} for {origin}. View and print: {link}',
  },
  payment_received: {
    label: 'Payment receipt', when: 'A payment is recorded on an invoice (with e-invoicing: once its receipt is registered).',
    email: true, sms: true,
    sms_text: '{company}: we received {amount} {currency} for {origin}. Thank you. Receipt {number}: {link}',
  },
  einvoice_cancelled: {
    label: 'Cancellation', when: 'A document the customer was sent is cancelled (at MoR too when e-invoicing is on).',
    email: true, sms: true,
    sms_text: '{company}: {document} {number} has been cancelled. Details: {link}',
  },
  payment_reminder: {
    label: 'Payment reminder', when: 'A payment reminder is sent from Accounting -> Receivables follow-up.',
    email: true, sms: true,
    sms_text: '{company}: a reminder that {amount} {currency} is overdue. Please pay at your earliest convenience. Thank you.',
  },
};

export const TEMPLATE_KEYS = ['company', 'customer', 'document', 'number', 'amount', 'currency', 'due', 'date', 'origin', 'irn', 'link'] as const;

/** Stored settings merged over the defaults (new events appear with their defaults). */
export function eventSettings(stored: unknown): Record<CustomerEvent, EventSetting> {
  const s = (stored && typeof stored === 'object' ? stored : {}) as Record<string, Partial<EventSetting>>;
  const out = {} as Record<CustomerEvent, EventSetting>;
  for (const e of CUSTOMER_EVENTS) {
    const d = EVENT_INFO[e];
    const v = s[e] ?? {};
    out[e] = {
      email: typeof v.email === 'boolean' ? v.email : d.email,
      sms: typeof v.sms === 'boolean' ? v.sms : d.sms,
      sms_text: typeof v.sms_text === 'string' && v.sms_text.trim() ? v.sms_text.trim() : d.sms_text,
    };
  }
  return out;
}

/** Unknown placeholders in a text, so the settings page can refuse them. */
export function unknownPlaceholders(text: string): string[] {
  return [...new Set([...text.matchAll(/\{([a-z_]+)\}/g)].map((m) => m[1]).filter((k) => !(TEMPLATE_KEYS as readonly string[]).includes(k)))];
}

/** Fills {key} placeholders; missing values become empty and doubled spaces collapse. */
export function render(text: string, vars: Partial<Record<(typeof TEMPLATE_KEYS)[number], string | null | undefined>>): string {
  return text
    .replace(/\{([a-z_]+)\}/g, (all, k: string) => ((TEMPLATE_KEYS as readonly string[]).includes(k) ? String(vars[k as keyof typeof vars] ?? '') : all))
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ ([,.])/g, '$1')
    .trim();
}

export function eventForDocument(documentType: string): CustomerEvent {
  return documentType === 'CRE' ? 'credit_note_posted' : documentType === 'DEB' ? 'debit_note_posted' : 'invoice_posted';
}

export const DOCUMENT_WORDS: Record<string, string> = { INV: 'invoice', CRE: 'credit note', DEB: 'debit note' };

/**
 * When an automatic message may go: posted documents that need no MoR registration, or that MoR
 * has registered. Refused or failed ones are never sent on their own (they are not legal yet).
 */
/** A POS sale's invoice goes alone when its receipt is still not registered after this long. */
export const POS_RECEIPT_WAIT_MINUTES = 5;

export function readyToSend(eimsStatus: string | null | undefined): boolean {
  return !eimsStatus || eimsStatus === 'not_required' || eimsStatus === 'registered';
}

// ── Public links ────────────────────────────────────────────────────────────────────────────

/** The key public link tokens are derived from (never sent anywhere). */
export function linkKey(env: NodeJS.ProcessEnv = process.env): Buffer {
  const raw = env.DOCUMENT_LINK_SECRET || env.ENCRYPTION_SECRET || env.JWT_SECRET || '';
  if (!raw) throw new Error('DOCUMENT_LINK_SECRET (or ENCRYPTION_SECRET) is not set: public links cannot be made');
  return crypto.createHash('sha256').update(`document-link:${raw}`).digest();
}

/** A link's token: HMAC of its id, so the same link can be shown again; 43 URL-safe characters. */
export function linkToken(key: Buffer, linkId: string): string {
  return crypto.createHmac('sha256', key).update(linkId).digest('base64url');
}

export const tokenHash = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

export const looksLikeToken = (t: string) => /^[A-Za-z0-9_-]{43}$/.test(t);

export function publicUrl(base: string, tenantSlug: string, token: string): string {
  return `${base.replace(/\/+$/, '')}/d/${encodeURIComponent(tenantSlug)}/${token}`;
}

/** Whether a link still opens. */
export function linkProblem(l: { revoked_at?: unknown; expires_at?: unknown }, now = new Date()): string | null {
  if (l.revoked_at) return 'This link has been withdrawn. Ask the sender for a new one.';
  if (l.expires_at && new Date(String(l.expires_at)) < now) return 'This link has expired. Ask the sender for a new one.';
  return null;
}

/** Fields a customer never sees on the public page (internal ids, notes, errors, who did what). */
const INTERNAL = new Set([
  'notes', 'created_by', 'updated_by', 'posted_by', 'created_by_name', 'salesperson_id', 'customer_id', 'source_model', 'source_id',
  'company_id', 'branch_id', 'totals_stale', 'eims_error_code', 'eims_error_message', 'eims_cancel_remark', 'contact_phone', 'contact_email',
  'reversed_invoice_id', 'product_id', 'uom_id', 'source_line_id', 'reversed_line_id', 'invoice_id', 'created_at', 'updated_at',
  'account_number', 'collector_name', 'memo', 'credit_notes',
]);

export function publicView<T>(value: T): T {
  if (Array.isArray(value)) return value.map((v) => publicView(v)) as T;
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (INTERNAL.has(k)) continue;
      out[k] = publicView(v);
    }
    return out as T;
  }
  return value;
}

export const money = (v: unknown) => Number(v ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** A date as YYYY-MM-DD. A Date from a DATE column is local midnight, so its local parts are used (not UTC). */
export function day(v: unknown): string {
  if (!v) return '';
  if (v instanceof Date) {
    const p = (n: number) => String(n).padStart(2, '0');
    return `${v.getFullYear()}-${p(v.getMonth() + 1)}-${p(v.getDate())}`;
  }
  return String(v).slice(0, 10);
}
