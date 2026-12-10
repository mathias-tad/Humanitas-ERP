/**
 * Reservations (featureslist §4 "Automated real-time stock reservation upon SO confirmation with
 * warehouse allocation"). Pure rules, tested.
 */

export type Availability = 'not_applicable' | 'available' | 'partial' | 'waiting';

const r4 = (n: number) => Math.round(n * 10_000) / 10_000;

/**
 * How much of a transfer's stock is held: every open line fully reserved = available, some = partial,
 * none = waiting. Transfers that take nothing out of a warehouse (receipts) are not_applicable.
 */
export function availabilityOf(canReserve: boolean, moves: { state?: unknown; quantity?: unknown; reserved_quantity?: unknown }[]): { status: Availability; reserved: number; quantity: number } {
  const open = moves.filter((m) => !['done', 'cancelled'].includes(String(m.state ?? 'draft')));
  const quantity = r4(open.reduce((a, m) => a + Number(m.quantity ?? 0), 0));
  const reserved = r4(open.reduce((a, m) => a + Math.min(Number(m.reserved_quantity ?? 0), Number(m.quantity ?? 0)), 0));
  if (!canReserve || !open.length) return { status: 'not_applicable', reserved, quantity };
  const full = open.every((m) => Number(m.reserved_quantity ?? 0) >= Number(m.quantity ?? 0));
  return { status: full ? 'available' : reserved > 0 ? 'partial' : 'waiting', reserved, quantity };
}

export interface WarehouseFree {
  warehouse_id: string;
  branch_id: string | null;
  free: Record<string, number>;
}

/**
 * Which warehouse an order ships from (pure; tested): the one that can send the most of what is
 * needed from free stock; on a tie, the order's own branch, then the earlier one in the list (the
 * company's usual order). Returns null when there is no warehouse.
 */
export function allocateWarehouse(needs: { product_id: string; quantity: number }[], warehouses: WarehouseFree[], branchId: string | null): string | null {
  if (!warehouses.length) return null;
  const total = needs.reduce((a, n) => a + n.quantity, 0);
  let best: { id: string; covered: number; own: boolean; index: number } | null = null;
  warehouses.forEach((w, index) => {
    const covered = r4(needs.reduce((a, n) => a + Math.min(n.quantity, Math.max(0, w.free[n.product_id] ?? 0)), 0));
    const own = !!branchId && w.branch_id === branchId;
    const better = !best
      || covered > best.covered
      || (covered === best.covered && own && !best.own);
    if (better) best = { id: w.warehouse_id, covered, own, index };
  });
  void total;
  return best ? (best as { id: string }).id : null;
}
