import type { PurchaseComparison } from '@/hooks/usePurchasing';

const OPEN = ['draft', 'sent', 'to_approve'];

/** Whether a request can still get alternatives or be chosen among them. */
export const isOpenRequest = (state: string) => OPEN.includes(state);

/** A short line under each request in the comparison: total, products offered, cheapest / earliest. */
export function comparisonNote(c: PurchaseComparison, orderId: string): string {
  const o = c.orders.find((x) => x.orderId === orderId);
  if (!o) return '';
  const parts: string[] = [];
  if (!o.complete) parts.push(`${o.productsOffered} of ${c.rows.length} products`);
  if (c.cheapestOrderId === orderId) parts.push('Cheapest');
  if (c.earliestOrderId === orderId) parts.push('Earliest');
  return parts.join(' · ');
}

/** How much cheaper the best offer of a product is than this one (0 for the best, null when not offered). */
export function overBest(c: PurchaseComparison, rowKey: string, orderId: string): number | null {
  const row = c.rows.find((r) => r.key === rowKey);
  const cell = row?.cells[orderId];
  if (!row || !cell) return null;
  const prices = Object.values(row.cells).filter((x): x is NonNullable<typeof x> => !!x).map((x) => x.netUnitPrice);
  const best = Math.min(...prices);
  return best > 0 ? Math.round(((cell.netUnitPrice - best) / best) * 1000) / 10 : 0;
}
