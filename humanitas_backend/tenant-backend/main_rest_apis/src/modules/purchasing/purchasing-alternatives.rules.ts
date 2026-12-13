/**
 * Alternative requests for quotation (Odoo "Alternatives" / "Compare product lines"): the same
 * products asked from several vendors, compared side by side, one chosen and the others cancelled.
 */

type Row = Record<string, any>;

export interface AlternativeOrder {
  id: string;
  name: string;
  vendor_name: string;
  state: string;
  currency: string;
  amount_untaxed: number | string;
  amount_total: number | string;
  date_planned: string | Date | null;
  lines: Row[];
}

export interface CompareCell {
  orderId: string;
  quantity: number;
  unitPrice: number;
  /** Price per unit after the line discount (what is really paid before tax). */
  netUnitPrice: number;
  subtotal: number;
  datePlanned: string | null;
  best: boolean;
}

export interface CompareRow {
  key: string;
  productId: string | null;
  name: string;
  cells: Record<string, CompareCell | null>;
}

const day = (v: unknown): string | null => {
  if (!v) return null;
  return v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10);
};
const round = (n: number, d = 4) => Math.round(n * 10 ** d) / 10 ** d;

/** States in which a request can still be compared, chosen or cancelled in favour of another. */
export const OPEN_RFQ_STATES = ['draft', 'sent', 'to_approve'] as const;
export const isOpenRfq = (state: string) => (OPEN_RFQ_STATES as readonly string[]).includes(state);

export function compareAlternatives(orders: AlternativeOrder[]) {
  const rows = new Map<string, CompareRow>();
  for (const o of orders) {
    for (const l of o.lines ?? []) {
      if (l.display_type) continue;
      const key = l.product_id ? `p:${l.product_id}` : `n:${String(l.name ?? '').trim().toLowerCase()}`;
      const row = rows.get(key) ?? { key, productId: l.product_id ?? null, name: String(l.product_name ?? l.name ?? ''), cells: {} };
      const qty = Number(l.quantity ?? 0);
      const price = Number(l.unit_price ?? 0);
      const net = price * (1 - Number(l.discount_percent ?? 0) / 100);
      const prev = row.cells[o.id];
      // The same product twice on one request: add the quantities, keep the weighted price.
      if (prev) {
        const q = prev.quantity + qty;
        const sub = prev.subtotal + Number(l.pre_tax_value ?? qty * net);
        row.cells[o.id] = { ...prev, quantity: q, subtotal: round(sub, 2), netUnitPrice: q ? round(sub / q) : prev.netUnitPrice };
      } else {
        row.cells[o.id] = {
          orderId: o.id, quantity: qty, unitPrice: price, netUnitPrice: round(net), subtotal: round(Number(l.pre_tax_value ?? qty * net), 2),
          datePlanned: day(l.date_planned), best: false,
        };
      }
      rows.set(key, row);
    }
  }
  for (const row of rows.values()) {
    for (const o of orders) if (!(o.id in row.cells)) row.cells[o.id] = null;
    const offers = Object.values(row.cells).filter((c): c is CompareCell => !!c && c.quantity > 0);
    if (offers.length > 1) {
      const best = Math.min(...offers.map((c) => c.netUnitPrice));
      for (const c of offers) c.best = c.netUnitPrice === best;
    }
  }

  const products = rows.size;
  const summary = orders.map((o) => {
    const offered = [...rows.values()].filter((r) => r.cells[o.id]).length;
    return {
      orderId: o.id, name: o.name, vendorName: o.vendor_name, state: o.state, currency: o.currency,
      amountUntaxed: Number(o.amount_untaxed ?? 0), amountTotal: Number(o.amount_total ?? 0), datePlanned: day(o.date_planned),
      productsOffered: offered, complete: offered === products,
    };
  });
  const complete = summary.filter((s) => s.complete && s.amountUntaxed > 0);
  const cheapest = complete.length ? complete.reduce((a, b) => (b.amountUntaxed < a.amountUntaxed ? b : a)).orderId : null;
  const dated = summary.filter((s) => s.datePlanned);
  const earliest = dated.length ? dated.reduce((a, b) => (String(b.datePlanned) < String(a.datePlanned) ? b : a)).orderId : null;
  return { orders: summary, rows: [...rows.values()], cheapestOrderId: cheapest, earliestOrderId: earliest };
}
