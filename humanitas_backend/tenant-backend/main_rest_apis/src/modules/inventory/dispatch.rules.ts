/**
 * Dispatch accuracy (featureslist §4 "Delivery Orders (DO) & Logistics Dispatch"). Pure rules, tested.
 *  - Weight and volume of each line from the product's packaging levels (unit, inner, case, pallet).
 *  - How a quantity breaks into whole packages ("2 × Case of 12 + 3 units") for the picker.
 *  - Scan verification: which lines were not scanned in full before the goods leave.
 */

export interface Packaging {
  product_id: string;
  name: string;
  level: string;
  quantity: number | string;
  weight_kg?: number | string | null;
  length_cm?: number | string | null;
  width_cm?: number | string | null;
  height_cm?: number | string | null;
  can_sell?: boolean;
  is_active?: boolean;
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const r6 = (n: number) => Math.round(n * 1_000_000) / 1_000_000;
const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));

/**
 * Weight (kg) and volume (m³) of one base unit: the Unit packaging when it has them, else the
 * smallest packaging that has them divided by how many units it holds. Null when unknown.
 */
export function unitMeasures(packagings: Packaging[]): { weight_kg: number | null; volume_m3: number | null } {
  const active = packagings.filter((p) => p.is_active !== false && Number(p.quantity) > 0)
    .sort((a, b) => (a.level === 'unit' ? -1 : b.level === 'unit' ? 1 : Number(a.quantity) - Number(b.quantity)));
  let weight: number | null = null;
  let volume: number | null = null;
  for (const p of active) {
    const q = Number(p.quantity);
    const w = num(p.weight_kg);
    if (weight === null && w !== null) weight = r6(w / q);
    const l = num(p.length_cm), wd = num(p.width_cm), h = num(p.height_cm);
    if (volume === null && l !== null && wd !== null && h !== null) volume = r6((l * wd * h) / 1_000_000 / q);
  }
  return { weight_kg: weight, volume_m3: volume };
}

/**
 * A quantity in whole packages, biggest first, then loose units: "2 × Case of 12 + 3 units".
 * Only packagings of more than one unit count; null when none fits.
 */
export function packBreakdown(quantity: number, packagings: Packaging[]): string | null {
  const packs = packagings.filter((p) => p.is_active !== false && p.level !== 'unit' && Number(p.quantity) > 1)
    .sort((a, b) => Number(b.quantity) - Number(a.quantity));
  let left = Math.round(Number(quantity) * 10_000) / 10_000;
  const parts: string[] = [];
  for (const p of packs) {
    const size = Number(p.quantity);
    const n = Math.floor(left / size + 1e-9);
    if (n > 0) {
      parts.push(`${n} × ${p.name}`);
      left = Math.round((left - n * size) * 10_000) / 10_000;
    }
  }
  if (!parts.length) return null;
  if (left > 0) parts.push(`${left} unit${left === 1 ? '' : 's'}`);
  return parts.join(' + ');
}

/** Totals of a shipment: quantity, weight and volume (when every line's is known), and packages. */
export function shipmentTotals(lines: { quantity: number; weight_kg: number | null; volume_m3: number | null; result_package_id?: string | null }[]) {
  const quantity = r3(lines.reduce((a, l) => a + Number(l.quantity), 0));
  const known = (k: 'weight_kg' | 'volume_m3') => lines.every((l) => l[k] !== null);
  const sum = (k: 'weight_kg' | 'volume_m3') => lines.reduce((a, l) => a + Number(l[k] ?? 0), 0);
  return {
    quantity,
    weight_kg: lines.length && known('weight_kg') ? r3(sum('weight_kg')) : null,
    /** Weight of the lines whose weight is known, when some are not. */
    weight_known_kg: r3(sum('weight_kg')),
    volume_m3: lines.length && known('volume_m3') ? r6(sum('volume_m3')) : null,
    packages: new Set(lines.map((l) => l.result_package_id).filter(Boolean)).size,
  };
}

/** The delivery steps whose goods must be scanned in full when scan verification is on. */
export function needsDispatchScan(t: { transfer_type: string; step?: string | null }, chainHasPack: boolean): boolean {
  if (t.transfer_type !== 'delivery') return false;
  if (t.step === 'pack') return true;
  if (!t.step) return true;
  return t.step === 'ship' && !chainHasPack;
}

/**
 * Lines not scanned in full (picked quantity, set by scanning, below or above the planned quantity),
 * as "Teff 1kg: 3 of 5 scanned". Empty when everything was scanned.
 */
export function unscannedLines(moves: { product_name?: string | null; quantity: number | string; picked_quantity?: number | string | null; state?: string | null }[]): string[] {
  return moves
    .filter((m) => m.state !== 'cancelled' && m.state !== 'done')
    .filter((m) => Number(m.picked_quantity ?? 0) !== Number(m.quantity))
    .map((m) => `${m.product_name ?? 'A product'}: ${Number(m.picked_quantity ?? 0)} of ${Number(m.quantity)} scanned`);
}
