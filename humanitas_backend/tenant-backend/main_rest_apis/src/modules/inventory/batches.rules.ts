/**
 * Batch and wave picking (featureslist §2; Odoo Batch / Wave Transfers). Pure rules, tested; the
 * service reads and writes the rows.
 */

export const BATCH_KINDS = ['batch', 'wave'] as const;
export type BatchKind = (typeof BATCH_KINDS)[number];
export const BATCH_STATES = ['draft', 'in_progress', 'done', 'cancelled'] as const;
export type BatchState = (typeof BATCH_STATES)[number];

/** Transfers that can still be picked and so can join a batch. */
export const OPEN_TRANSFER_STATES = ['draft', 'waiting', 'ready', 'in_progress'];

export interface BatchCandidate {
  id: string;
  name: string;
  state: string;
  transfer_type: string;
  step?: string | null;
  from_warehouse_id?: string | null;
  to_warehouse_id?: string | null;
  batch_id?: string | null;
  batch_state?: string | null;
}

/** The warehouse a transfer is picked in: where goods leave from, or (receipts) where they arrive. */
export function pickingWarehouse(t: Pick<BatchCandidate, 'transfer_type' | 'from_warehouse_id' | 'to_warehouse_id'>): string | null {
  if (t.transfer_type === 'receipt' || t.transfer_type === 'return_in') return t.to_warehouse_id ?? null;
  return t.from_warehouse_id ?? t.to_warehouse_id ?? null;
}

/**
 * Why these transfers cannot go into one batch together (null when they can): every one open and
 * free (not in another open batch), all of the same warehouse, type and step, so one picker does
 * them in one round.
 */
export function batchProblem(transfers: BatchCandidate[], batchId: string | null = null): string | null {
  if (!transfers.length) return 'Choose at least one transfer';
  for (const t of transfers) {
    if (!OPEN_TRANSFER_STATES.includes(t.state)) return `${t.name} is ${t.state === 'done' ? 'done' : 'cancelled'}; only open transfers go in a batch`;
    if (t.batch_id && t.batch_id !== batchId && t.batch_state && ['draft', 'in_progress'].includes(t.batch_state)) {
      return `${t.name} is already in another open batch`;
    }
  }
  const [first] = transfers;
  const wh = pickingWarehouse(first);
  for (const t of transfers.slice(1)) {
    if (t.transfer_type !== first.transfer_type) return `${t.name} is a different kind of transfer; a batch holds one kind`;
    if ((t.step ?? null) !== (first.step ?? null)) return `${t.name} is a different step; a batch holds one step`;
    if (pickingWarehouse(t) !== wh) return `${t.name} is picked in another warehouse; a batch holds one warehouse`;
  }
  return null;
}

/** The size of a wave: 10 unless asked, never more than 100. */
export function waveSize(asked: unknown): number {
  const n = Math.floor(Number(asked ?? 10));
  if (!Number.isFinite(n) || n < 1) return 10;
  return Math.min(n, 100);
}

export interface PickLine {
  from_location_id: string | null;
  from_location_code: string | null;
  product_id: string;
  product_name: string;
  sku: string | null;
  lot_id: string | null;
  lot_name: string | null;
  quantity: number | string;
  transfer_name: string;
}

export interface PickRow {
  from_location_code: string | null;
  product_id: string;
  product_name: string;
  sku: string | null;
  lot_name: string | null;
  quantity: number;
  transfers: string[];
}

const round4 = (n: number) => Math.round(n * 10_000) / 10_000;

/**
 * One pick list for the whole batch: the lines of all its transfers added up per location,
 * product and lot, sorted by location then product, each saying which transfers it is for.
 */
export function pickList(lines: PickLine[]): PickRow[] {
  const by = new Map<string, PickRow>();
  for (const l of lines) {
    const key = `${l.from_location_id ?? ''}|${l.product_id}|${l.lot_id ?? ''}`;
    const row = by.get(key) ?? {
      from_location_code: l.from_location_code ?? null, product_id: l.product_id, product_name: l.product_name, sku: l.sku ?? null,
      lot_name: l.lot_name ?? null, quantity: 0, transfers: [],
    };
    row.quantity = round4(row.quantity + Number(l.quantity ?? 0));
    if (!row.transfers.includes(l.transfer_name)) row.transfers.push(l.transfer_name);
    by.set(key, row);
  }
  return [...by.values()].sort((a, b) =>
    String(a.from_location_code ?? '').localeCompare(String(b.from_location_code ?? ''))
    || a.product_name.localeCompare(b.product_name)
    || String(a.lot_name ?? '').localeCompare(String(b.lot_name ?? '')));
}
