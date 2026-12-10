/**
 * Standard costing (featureslist §2 "Standard Costing with variance reporting against actual
 * purchase prices"). Pure rules, tested.
 *
 * A product valued at standard cost enters stock at its standard (the product's cost price), not at
 * what was paid. The difference is the purchase price variance (PPV) of that receipt:
 *   (actual − standard) × quantity; positive = paid more than standard (unfavourable),
 *   negative = paid less (favourable).
 * When the standard itself changes, the stock on hand is revalued:
 *   (new − old) × quantity on hand; positive = stock is worth more.
 */

const round2 = (n: number) => Math.round(n * 100) / 100;
const round4 = (n: number) => Math.round(n * 10_000) / 10_000;

export type VarianceKind = 'purchase_price' | 'revaluation';

/** The purchase price variance of one receipt line, or null when there is none to record. */
export function purchasePriceVariance(quantity: number, standard: number, actual: number | null | undefined): number | null {
  if (actual === null || actual === undefined || !(Number(actual) > 0)) return null;
  const amount = round2((Number(actual) - Number(standard)) * Number(quantity));
  return amount === 0 ? null : amount;
}

/** What the stock on hand gains or loses when the standard changes, or null when nothing changes. */
export function revaluationAmount(quantity: number, oldCost: number, newCost: number): number | null {
  const amount = round2((Number(newCost) - Number(oldCost)) * Number(quantity));
  return amount === 0 ? null : amount;
}

export interface VarianceRow {
  kind: VarianceKind;
  product_id: string;
  product_name: string;
  sku?: string | null;
  partner_name?: string | null;
  quantity: number | string;
  standard_cost: number | string;
  actual_cost: number | string | null;
  amount: number | string;
  created_at: string | Date;
  current_cost?: number | string | null;
}

const monthOf = (d: string | Date) => (d instanceof Date ? d.toISOString() : String(d)).slice(0, 7);

/**
 * The cost variance report: totals, purchase price variance by product (with the average price
 * really paid, how far it is from the standard and a suggested standard), by vendor and by month,
 * and the revaluations. Products and vendors are sorted by the size of their variance.
 */
export function summarizeVariances(rows: VarianceRow[]) {
  let unfavourable = 0;
  let favourable = 0;
  let revaluation = 0;
  const products = new Map<string, {
    product_id: string; product_name: string; sku: string | null; receipts: number; quantity: number; paid: number; at_standard: number;
    variance: number; current_cost: number | null;
  }>();
  const vendors = new Map<string, { partner_name: string; receipts: number; quantity: number; variance: number }>();
  const months = new Map<string, { month: string; purchase_price: number; revaluation: number }>();
  for (const r of rows) {
    const amount = Number(r.amount);
    const month = months.get(monthOf(r.created_at)) ?? { month: monthOf(r.created_at), purchase_price: 0, revaluation: 0 };
    if (r.kind === 'revaluation') {
      revaluation = round2(revaluation + amount);
      month.revaluation = round2(month.revaluation + amount);
      months.set(month.month, month);
      continue;
    }
    if (amount > 0) unfavourable = round2(unfavourable + amount);
    else favourable = round2(favourable - amount);
    month.purchase_price = round2(month.purchase_price + amount);
    months.set(month.month, month);
    const qty = Number(r.quantity);
    const p = products.get(r.product_id) ?? {
      product_id: r.product_id, product_name: r.product_name, sku: r.sku ?? null, receipts: 0, quantity: 0, paid: 0, at_standard: 0, variance: 0,
      current_cost: r.current_cost === null || r.current_cost === undefined ? null : Number(r.current_cost),
    };
    p.receipts += 1;
    p.quantity = round4(p.quantity + qty);
    p.paid = round2(p.paid + qty * Number(r.actual_cost ?? 0));
    p.at_standard = round2(p.at_standard + qty * Number(r.standard_cost));
    p.variance = round2(p.variance + amount);
    products.set(r.product_id, p);
    const vendorName = (r.partner_name ?? '').trim() || 'No vendor';
    const v = vendors.get(vendorName) ?? { partner_name: vendorName, receipts: 0, quantity: 0, variance: 0 };
    v.receipts += 1;
    v.quantity = round4(v.quantity + qty);
    v.variance = round2(v.variance + amount);
    vendors.set(vendorName, v);
  }
  const byProduct = [...products.values()].map((p) => {
    const averagePaid = p.quantity ? round4(p.paid / p.quantity) : 0;
    const standard = p.current_cost ?? (p.quantity ? round4(p.at_standard / p.quantity) : 0);
    return {
      product_id: p.product_id, product_name: p.product_name, sku: p.sku, receipts: p.receipts, quantity: p.quantity,
      average_paid: averagePaid,
      standard_cost: standard,
      variance: p.variance,
      /** How far the average price paid is from the current standard, in percent (null without a standard). */
      gap_percent: standard > 0 ? Math.round(((averagePaid - standard) / standard) * 1000) / 10 : null,
      /** Suggest moving the standard to what is really paid when it is more than 5% away. */
      suggested_standard: standard > 0 && Math.abs(averagePaid - standard) / standard > 0.05 ? round2(averagePaid) : null,
    };
  }).sort((a, b) => Math.abs(b.variance) - Math.abs(a.variance) || a.product_name.localeCompare(b.product_name));
  return {
    totals: {
      purchase_price_variance: round2(unfavourable - favourable),
      unfavourable,
      favourable,
      revaluation,
      receipts: rows.filter((r) => r.kind === 'purchase_price').length,
      revaluations: rows.filter((r) => r.kind === 'revaluation').length,
    },
    products: byProduct,
    vendors: [...vendors.values()].sort((a, b) => Math.abs(b.variance) - Math.abs(a.variance) || a.partner_name.localeCompare(b.partner_name)),
    months: [...months.values()].sort((a, b) => a.month.localeCompare(b.month)),
  };
}
