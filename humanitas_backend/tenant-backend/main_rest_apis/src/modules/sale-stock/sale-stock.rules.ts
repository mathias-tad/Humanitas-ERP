/**
 * Sales <-> Inventory bridge rules (featureslist §28): pure, shared by the service and the tests.
 */
export interface OrderGoodsLine {
  id: string;
  product_id: string;
  quantity: number | string;
  product_type?: string | null;
}

/**
 * Spread what was delivered of each product over the order's lines of that product, in line
 * order: the first line is filled before the next one gets anything. Returns line id -> quantity.
 * A return (negative net) can only bring a line down to zero.
 */
export function allocateDelivered(lines: OrderGoodsLine[], deliveredByProduct: Record<string, number>): Record<string, number> {
  const left: Record<string, number> = { ...deliveredByProduct };
  const out: Record<string, number> = {};
  for (const l of lines) {
    const want = Number(l.quantity);
    const have = Math.max(0, left[l.product_id] ?? 0);
    const take = Math.min(want, have);
    out[l.id] = round4(take);
    left[l.product_id] = round4((left[l.product_id] ?? 0) - take);
  }
  // Anything delivered beyond the ordered quantities stays on the last line of the product.
  for (const [productId, extra] of Object.entries(left)) {
    if (extra <= 0) continue;
    const last = [...lines].reverse().find((l) => l.product_id === productId);
    if (last) out[last.id] = round4(out[last.id] + extra);
  }
  return out;
}

/** What still has to go out: one move per product (goods only), quantity ordered minus delivered. */
export function remainingMoves(lines: (OrderGoodsLine & { qty_delivered?: number | string })[]): { product_id: string; quantity: number }[] {
  const byProduct = new Map<string, number>();
  for (const l of lines) {
    if (l.product_type === 'service') continue;
    const rest = Number(l.quantity) - Number(l.qty_delivered ?? 0);
    if (rest > 0) byProduct.set(l.product_id, round4((byProduct.get(l.product_id) ?? 0) + rest));
  }
  return [...byProduct.entries()].map(([product_id, quantity]) => ({ product_id, quantity }));
}

/** A transfer that still counts as an open delivery of the order. */
export const isOpenTransfer = (state: string) => !['done', 'cancelled'].includes(state);

const round4 = (v: number) => Math.round(v * 10_000) / 10_000;
