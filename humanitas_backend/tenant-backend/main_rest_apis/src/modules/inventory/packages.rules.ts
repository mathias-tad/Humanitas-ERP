/**
 * Packages and pallets (featureslist §2; Odoo packages). Pure rules, tested; the service moves
 * the quants. A package's contents are the quants carrying its id.
 */

export const PACKAGE_TYPES = ['box', 'pallet', 'crate', 'bag', 'container', 'other'] as const;
export type PackageType = (typeof PACKAGE_TYPES)[number];

const round4 = (n: number) => Math.round(n * 10_000) / 10_000;

export interface PackLine { product_id: string; lot_id?: string | null; quantity: number }

/**
 * Why these lines cannot be packed, or null: quantities above zero, no product and lot twice, each
 * tracked product with its lot or serial, and never more than the loose stock there.
 * `loose` is the loose quantity per "product|lot" in the location; `tracking` per product.
 */
export function packProblem(
  lines: PackLine[],
  loose: Record<string, number>,
  tracking: Record<string, string>,
  names: Record<string, string> = {},
): string | null {
  if (!lines.length) return 'Choose what to put in the package';
  const seen = new Set<string>();
  for (const l of lines) {
    const name = names[l.product_id] ?? 'A product';
    if (!(Number(l.quantity) > 0)) return `${name}: the quantity must be more than zero`;
    const key = `${l.product_id}|${l.lot_id ?? ''}`;
    if (seen.has(key)) return `${name} is on the list twice; put it on one line`;
    seen.add(key);
    const t = tracking[l.product_id] ?? 'none';
    if (t !== 'none' && !l.lot_id) return `${name} is tracked by ${t}; choose the ${t === 'serial' ? 'serial number' : 'lot'}`;
    if (t === 'serial' && Number(l.quantity) !== 1) return `${name}: a serial number is one item`;
    const have = round4(Number(loose[key] ?? 0));
    if (Number(l.quantity) > have) return `${name}: only ${have} loose here to pack`;
  }
  return null;
}

/** A package is somewhere only with stock in it, and all of it in one location. */
export function packageWhere(contents: { location_id: string; quantity: number | string }[]): { location_id: string | null; state: 'empty' | 'in_use' | 'split' } {
  const held = contents.filter((c) => Number(c.quantity) > 0);
  if (!held.length) return { location_id: null, state: 'empty' };
  const locations = new Set(held.map((c) => c.location_id));
  return locations.size === 1 ? { location_id: held[0].location_id, state: 'in_use' } : { location_id: held[0].location_id, state: 'split' };
}

/** "3 products · 48 units" for lists and labels. */
export function contentsSummary(contents: { product_id: string; quantity: number | string }[]): { products: number; quantity: number; text: string } {
  const held = contents.filter((c) => Number(c.quantity) > 0);
  const products = new Set(held.map((c) => c.product_id)).size;
  const quantity = round4(held.reduce((s, c) => s + Number(c.quantity), 0));
  return { products, quantity, text: products ? `${products} product${products === 1 ? '' : 's'} · ${quantity} units` : 'Empty' };
}

/** Which transfers can put their lines in a package: the goods must arrive somewhere in a warehouse. */
export function canPutInPack(transferType: string, step?: string | null): boolean {
  if (transferType === 'delivery' || transferType === 'return_out') return false;
  return step !== 'ship';
}
