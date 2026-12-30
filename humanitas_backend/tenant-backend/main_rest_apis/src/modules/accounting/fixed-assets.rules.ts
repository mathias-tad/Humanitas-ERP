/**
 * Fixed assets (featureslist §6): how an asset is depreciated, and the entries it posts.
 * Amounts are handled in cents; every schedule ends exactly on cost - salvage.
 *
 * Linear: the same amount every month: (cost - salvage) / life in months, or (cost - salvage) x
 *   yearly rate / 12 when there is no life. Depreciation already done before the asset entered
 *   these books (opening depreciation) shortens the schedule.
 * Degressive (declining balance): each year of the asset's life starts from its book value and
 *   depreciates it at the yearly rate, spread evenly over the 12 months. With a useful life it
 *   switches to linear when that gives more (so it ends on time); without one it ends when what
 *   is left is no more than 1% of the depreciable amount, which goes in the last month.
 * The month the asset starts is depreciated in full; the month it is disposed of is not.
 *
 * Ethiopian tax rates (Income Tax Proclamation 979/2016 and its regulation) are the starter
 * categories: buildings 5% linear; computers, software and data equipment 20% linear or 25%
 * declining; other business assets 15% linear or 20% declining; intangibles linear. They are only
 * starting points: the company edits them.
 */
import { cents, fromCents, type EntryLine } from './accounting.rules';

export type AssetMethod = 'linear' | 'degressive' | 'units_of_production';

export interface DepreciationBasis {
  cost: number | string;
  salvage_value?: number | string | null;
  opening_depreciation?: number | string | null;
  method: AssetMethod;
  /** Yearly rate in percent. */
  rate?: number | string | null;
  life_months?: number | null;
  /** First day of the first month depreciated (any day of that month is accepted). */
  depreciation_start: string;
  /** Total expected units for units-of-production method. */
  total_units?: number | null;
}

export interface ScheduleLine {
  sequence: number;
  /** Last day of the month. */
  date: string;
  amount: number;
  cumulative: number;
  book_value: number;
}

const MAX_MONTHS = 1200;

/** Last day of the month `offset` months after the month of `date` (YYYY-MM-DD). */
export function monthEnd(date: string, offset = 0): string {
  const y = Number(date.slice(0, 4));
  const m = Number(date.slice(5, 7)) - 1 + offset;
  const d = new Date(Date.UTC(y, m + 1, 0));
  return d.toISOString().slice(0, 10);
}

/** First day of the month of `date`. */
export function monthStart(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

/** What is wrong with a basis, or null. */
export function basisProblem(b: DepreciationBasis): string | null {
  const cost = cents(b.cost);
  const salvage = cents(b.salvage_value ?? 0);
  const opening = cents(b.opening_depreciation ?? 0);
  if (!(cost > 0)) return 'The cost must be more than zero';
  if (salvage < 0 || opening < 0) return 'Salvage value and opening depreciation cannot be negative';
  if (salvage + opening > cost) return 'Salvage value plus opening depreciation cannot be more than the cost';
  const rate = b.rate === null || b.rate === undefined || b.rate === '' ? null : Number(b.rate);
  const life = b.life_months ?? null;
  if (b.method === 'units_of_production') {
    if (!b.total_units || b.total_units <= 0) return 'Units-of-production needs total expected units';
    if (!/^\d{4}-\d{2}-\d{2}/.test(b.depreciation_start ?? '')) return 'The depreciation start date is missing';
    return null;
  }
  if (rate === null && life === null) return 'Give a yearly rate or a useful life';
  if (rate !== null && !(rate > 0 && rate <= 100)) return 'The yearly rate must be between 0 and 100%';
  if (life !== null && !(Number.isInteger(life) && life >= 1 && life <= MAX_MONTHS)) return 'The useful life must be 1 to 1200 months';
  if (b.method === 'degressive' && rate === null) return 'Declining balance needs a yearly rate';
  if (!/^\d{4}-\d{2}-\d{2}/.test(b.depreciation_start ?? '')) return 'The depreciation start date is missing';
  return null;
}

/** The whole depreciation schedule of an asset, from its start month. */
export function depreciationSchedule(b: DepreciationBasis): ScheduleLine[] {
  const problem = basisProblem(b);
  if (problem) throw new Error(problem);
  const cost = cents(b.cost);
  const salvage = cents(b.salvage_value ?? 0);
  const opening = cents(b.opening_depreciation ?? 0);
  const depreciable = cost - salvage;
  const rate = b.rate === null || b.rate === undefined || b.rate === '' ? null : Number(b.rate);
  const life = b.life_months ?? null;
  const start = monthStart(b.depreciation_start);

  const lines: ScheduleLine[] = [];
  let done = opening;
  const push = (amount: number) => {
    done += amount;
    lines.push({ sequence: lines.length + 1, date: monthEnd(start, lines.length), amount: fromNumber(amount), cumulative: fromNumber(done), book_value: fromNumber(cost - done) });
  };

  if (b.method === 'linear') {
    const monthly = life !== null ? Math.round(depreciable / life) : Math.round((depreciable * rate!) / 1200);
    if (monthly <= 0) {
      if (depreciable - done > 0) push(depreciable - done);
      return lines;
    }
    while (done < depreciable && lines.length < MAX_MONTHS) {
      const left = depreciable - done;
      // The last month takes what is left, also the few cents rounding leaves behind.
      push(left <= monthly || (life !== null && lines.length === life - 1) ? left : monthly);
    }
    return lines;
  }

  // Declining balance.
  const threshold = life === null ? Math.max(Math.round(depreciable / 100), 1) : 0;
  let yearMonthly = 0;
  while (done < depreciable && lines.length < MAX_MONTHS) {
    const left = depreciable - done;
    if (lines.length % 12 === 0) {
      const book = cost - done - salvage;
      yearMonthly = Math.round((book * rate!) / 1200);
    }
    let amount = yearMonthly;
    if (life !== null) {
      const monthsLeft = life - lines.length;
      if (monthsLeft <= 1) amount = left;
      else amount = Math.max(amount, Math.round(left / monthsLeft));
    }
    if (amount <= 0 || left - amount <= threshold) amount = left;
    push(Math.min(amount, left));
  }
  return lines;
}

const fromNumber = (c: number) => Number(fromCents(c));

/** One month's depreciation: Dr depreciation expense, Cr accumulated depreciation. */
export function depreciationEntryLines(
  a: { expense_account_id: string; depreciation_account_id: string; label: string },
  amount: number | string,
): EntryLine[] {
  const v = cents(amount);
  return [
    { account_id: a.expense_account_id, debit: v / 100, credit: 0, label: a.label },
    { account_id: a.depreciation_account_id, debit: 0, credit: v / 100, label: a.label },
  ];
}

/** Buying an asset outside a vendor bill: Dr asset account, Cr the account it was paid from. */
export function acquisitionEntryLines(
  a: { asset_account_id: string; counterpart_account_id: string; label: string },
  cost: number | string,
): EntryLine[] {
  const v = cents(cost);
  return [
    { account_id: a.asset_account_id, debit: v / 100, credit: 0, label: a.label },
    { account_id: a.counterpart_account_id, debit: 0, credit: v / 100, label: a.label },
  ];
}

export interface DisposalInput {
  label: string;
  cost: number | string;
  /** Depreciation in the books at the disposal: posted lines plus opening depreciation. */
  accumulated: number | string;
  /** Opening depreciation is not in the accumulated depreciation account unless it was posted as an opening balance. */
  sale_amount?: number | string | null;
  asset_account_id: string;
  depreciation_account_id: string;
  proceeds_account_id?: string | null;
  gain_account_id: string;
  loss_account_id: string;
}

/**
 * Disposal (sale or scrap): the cost leaves the asset account, the accumulated depreciation is
 * cleared, the sale price goes to where the money is, and the difference with the book value is a
 * gain or a loss.
 */
export function disposalEntryLines(d: DisposalInput): { lines: EntryLine[]; gain: number } {
  const cost = cents(d.cost);
  const acc = cents(d.accumulated);
  const sale = cents(d.sale_amount ?? 0);
  if (sale > 0 && !d.proceeds_account_id) throw new Error('Choose where the sale money went');
  const book = cost - acc;
  const gain = sale - book;
  const lines: EntryLine[] = [];
  const dr = (account: string, v: number, label: string) => lines.push({ account_id: account, debit: v / 100, credit: 0, label });
  const cr = (account: string, v: number, label: string) => lines.push({ account_id: account, debit: 0, credit: v / 100, label });
  if (acc > 0) dr(d.depreciation_account_id, acc, `${d.label} accumulated depreciation`);
  if (sale > 0) dr(d.proceeds_account_id!, sale, `${d.label} sale`);
  cr(d.asset_account_id, cost, `${d.label} cost`);
  if (gain > 0) cr(d.gain_account_id, gain, `${d.label} gain on disposal`);
  if (gain < 0) dr(d.loss_account_id, -gain, `${d.label} loss on disposal`);
  return { lines, gain: fromNumber(gain) };
}

/** Starter categories with the Ethiopian tax rates; accounts are chart codes. */
export const STARTER_CATEGORIES: {
  preset: string; name: string; method: AssetMethod; rate: number; asset: string; depreciation: string; expense: string;
}[] = [
  { preset: 'et_buildings', name: 'Buildings and structural improvements', method: 'linear', rate: 5, asset: '1500', depreciation: '1590', expense: '6600' },
  { preset: 'et_computers', name: 'Computers, software and data equipment', method: 'linear', rate: 20, asset: '1500', depreciation: '1590', expense: '6600' },
  { preset: 'et_vehicles', name: 'Vehicles', method: 'linear', rate: 15, asset: '1500', depreciation: '1590', expense: '6600' },
  { preset: 'et_machinery', name: 'Machinery and equipment', method: 'linear', rate: 15, asset: '1500', depreciation: '1590', expense: '6600' },
  { preset: 'et_furniture', name: 'Furniture and office equipment', method: 'linear', rate: 15, asset: '1500', depreciation: '1590', expense: '6600' },
  { preset: 'et_intangibles', name: 'Intangible assets (licences, software rights)', method: 'linear', rate: 10, asset: '1600', depreciation: '1690', expense: '6610' },
];

/** Next asset code: AST/2026/0001 (the highest number used that year plus one). */
export function nextAssetCode(year: number, used: string[]): string {
  const prefix = `AST/${year}/`;
  const max = used.filter((c) => c.startsWith(prefix)).map((c) => Number(c.slice(prefix.length)) || 0).reduce((m, n) => Math.max(m, n), 0);
  return `${prefix}${String(max + 1).padStart(4, '0')}`;
}

/**
 * Depreciation for units-of-production: (cost - salvage) * (units_this_period / total_units).
 * Returns cents. The last posting takes whatever is left so the total matches exactly.
 */
export function unitsDepreciationAmount(
  cost: number | string, salvage: number | string, totalUnits: number, unitsUsed: number, unitsThisPeriod: number,
  accumulatedDepreciation: number | string,
): number {
  const depreciable = cents(cost) - cents(salvage);
  const accumulated = cents(accumulatedDepreciation);
  const remaining = depreciable - accumulated;
  if (remaining <= 0 || totalUnits <= 0) return 0;
  const ratePerUnit = depreciable / totalUnits;
  const raw = Math.round(ratePerUnit * unitsThisPeriod);
  return Math.min(raw, remaining);
}

/** Cost on a vendor bill line as the bill posts it to the asset account: before VAT, with any tax that is not recovered. */
export function billLineAssetCost(l: { pre_tax_value: number | string; tax_amount: number | string; tax_code: string | null }): number {
  const net = cents(l.pre_tax_value);
  const tax = l.tax_code === 'VAT15' ? 0 : cents(l.tax_amount);
  return fromNumber(net + tax);
}
