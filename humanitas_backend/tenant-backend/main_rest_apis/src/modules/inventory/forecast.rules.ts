/**
 * Pure forecast rules (featureslist §2; Odoo Forecasted report): running balance, sorting by date,
 * and first date stock runs out.
 */
import { forecastQty } from './replenishment.rules';

const round4 = (n: number) => Math.round(n * 10_000) / 10_000;

export interface ForecastMoveInput {
  id: string;
  transfer_id: string;
  document_name: string;
  transfer_type: string;
  state: string;
  scheduled_date?: string | Date | null;
  created_at?: string | Date | null;
  partner_name?: string | null;
  quantity: number | string;
  direction: 'in' | 'out';
  warehouse_id?: string | null;
  warehouse_name?: string | null;
}

export interface ForecastTimelineEntry {
  id: string;
  transfer_id: string;
  date: string;
  document_name: string;
  transfer_type: string;
  partner_name: string | null;
  quantity: number;
  balance: number;
  warehouse_id: string | null;
  warehouse_name: string | null;
}

export function moveDateIso(scheduled: string | Date | null | undefined, created: string | Date | null | undefined): string {
  const raw = scheduled ?? created;
  if (!raw) return '';
  if (raw instanceof Date) return raw.toISOString().slice(0, 10);
  return String(raw).slice(0, 10);
}

/** Sort open moves chronologically by scheduled_date (else created_at), then document_name, then id. */
export function sortForecastMoves(moves: ForecastMoveInput[]): ForecastMoveInput[] {
  return [...moves].sort((a, b) => {
    const da = moveDateIso(a.scheduled_date, a.created_at);
    const db = moveDateIso(b.scheduled_date, b.created_at);
    const cmp = da.localeCompare(db);
    if (cmp !== 0) return cmp;
    const doc = a.document_name.localeCompare(b.document_name);
    if (doc !== 0) return doc;
    return a.id.localeCompare(b.id);
  });
}

/** Build the running-balance timeline and find the first date the balance drops below zero. */
export function buildForecastTimeline(
  onHand: number,
  moves: ForecastMoveInput[],
): { timeline: ForecastTimelineEntry[]; runs_out_on: string | null } {
  const sorted = sortForecastMoves(moves);
  let balance = round4(Number(onHand || 0));
  let runsOutOn: string | null = null;
  const timeline: ForecastTimelineEntry[] = [];

  for (const m of sorted) {
    const mag = Math.abs(Number(m.quantity || 0));
    const signed = m.direction === 'in' ? round4(mag) : round4(-mag);
    balance = round4(balance + signed);
    const date = moveDateIso(m.scheduled_date, m.created_at);
    if (runsOutOn === null && balance < 0 && date) {
      runsOutOn = date;
    }
    timeline.push({
      id: m.id,
      transfer_id: m.transfer_id,
      date,
      document_name: m.document_name,
      transfer_type: m.transfer_type,
      partner_name: m.partner_name ?? null,
      quantity: signed,
      balance,
      warehouse_id: m.warehouse_id ?? null,
      warehouse_name: m.warehouse_name ?? null,
    });
  }

  return { timeline, runs_out_on: runsOutOn };
}

export { forecastQty };

/**
 * Stock a new order can take now: on hand, less damaged / quarantine (staging) stock and less what
 * is already held for other deliveries; never below zero.
 */
export function freeQty(onHand: number, staging: number, held: number): number {
  return Math.max(0, round4(Number(onHand) - Number(staging) - Number(held)));
}

