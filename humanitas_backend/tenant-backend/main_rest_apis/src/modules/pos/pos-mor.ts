import type { Queryable } from '../../common/records/record-scope';

type Row = Record<string, any>;

/** Invoice states in which MoR has not (yet) given the sale an IRN. */
export const MOR_WAITING_STATES = ['ready', 'pending', 'queued', 'refused', 'failed'] as const;

/** What the cashier sees about a sale's MoR registration. */
export function morLabel(o: Row): string | null {
  if (!o.mor_required) return null;
  if (o.irn) return 'Registered with MoR';
  if (o.invoice_status === 'failed') return `The invoice could not be made: ${o.invoice_error || 'unknown error'}`;
  switch (o.mor_status) {
    case 'ready': return 'Waiting to be sent to MoR by accounting';
    case 'pending':
    case 'queued': return 'MoR is not answering; the sale is sent again automatically';
    case 'refused': return `Refused by MoR${o.mor_error ? `: ${o.mor_error}` : ''}`;
    case 'failed': return `Sending to MoR failed${o.mor_error ? `: ${o.mor_error}` : ''}`;
    case 'cancelled': return 'Cancelled at MoR';
    default: return 'The invoice is being made';
  }
}

/**
 * Adds each sale's MoR registration from its invoice: irn, qr_code (MoR's signed QR), mor_status,
 * mor_error, invoice_name, mor_required and receipt_ready. A sale needs MoR when its invoice went to
 * e-invoicing, or, before the invoice exists, when e-invoicing is on for its company. The final
 * receipt is printed only once MoR gave an IRN (accreditation 5.1.1.3).
 */
export async function attachMor(conn: Queryable, orders: Row[]): Promise<Row[]> {
  if (!orders.length) return orders;
  const ids = [...new Set(orders.map((o) => o.invoice_id).filter(Boolean).map(String))];
  const invoices = new Map<string, Row>();
  if (ids.length) {
    const rows: Row[] = await conn.query(
      `SELECT id, name, irn, eims_signed_qr, eims_status, eims_error_code, eims_error_message, eims_ack_date
         FROM invoices WHERE id = ANY($1::uuid[])`,
      [ids],
    ).catch(() => []);
    for (const r of rows) invoices.set(String(r.id), r);
  }
  const enabled = new Map<string, boolean>();
  const onFor = async (companyId: string | null): Promise<boolean> => {
    const key = companyId ?? '';
    if (!enabled.has(key)) {
      const rows: Row[] = await conn.query(
        `SELECT enabled, onboarding_state FROM eims_settings WHERE company_id IS NOT DISTINCT FROM $1
             OR (company_id IS NULL AND (SELECT count(*) FROM companies WHERE COALESCE(is_active, true)) <= 1)
          ORDER BY (company_id IS NULL) LIMIT 1`,
        [companyId],
      ).catch(() => []);
      enabled.set(key, !!rows[0]?.enabled && rows[0]?.onboarding_state === 'locked');
    }
    return enabled.get(key)!;
  };
  for (const o of orders) {
    const inv = o.invoice_id ? invoices.get(String(o.invoice_id)) : undefined;
    if (inv) {
      o.invoice_name = inv.name ?? null;
      o.irn = inv.irn ?? o.irn ?? null;
      o.qr_code = inv.eims_signed_qr ?? o.qr_code ?? null;
      o.mor_status = inv.eims_status ?? null;
      o.mor_error = inv.eims_error_message ?? null;
      o.mor_ack_date = inv.eims_ack_date ?? null;
      o.mor_required = !!inv.eims_status && inv.eims_status !== 'not_required';
    } else {
      o.invoice_name = null;
      o.mor_status = null;
      o.mor_error = null;
      o.mor_ack_date = null;
      o.mor_required = o.state === 'draft' ? false : await onFor((o.company_id as string | null) ?? null);
    }
    o.receipt_ready = !o.mor_required || !!o.irn;
    o.mor_label = morLabel(o);
  }
  return orders;
}
