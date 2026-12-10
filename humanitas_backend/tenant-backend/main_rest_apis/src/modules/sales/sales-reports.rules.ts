/**
 * Pure arithmetic for Sales Intelligence & Executive Reports (featureslist §4).
 * No database or NestJS imports; every amount is rounded to 2 decimals.
 */

export type TrendGranularity = 'day' | 'week' | 'month';

export const round2 = (n: number): number =>
  Math.round((n + (n >= 0 ? 1e-9 : -1e-9)) * 100) / 100;

export function growthPercent(current: number, previous: number): number {
  const c = round2(current);
  const p = round2(previous);
  if (p === 0) return c > 0 ? 100 : 0;
  const diff = round2(c - p);
  return round2((diff / Math.abs(p)) * 100);
}

export interface TrendBucketInput {
  period: string;
  order_revenue: number | string;
  invoice_revenue: number | string;
  order_count: number | string;
  invoice_count: number | string;
}

export interface TrendRow {
  period: string;
  order_revenue: number;
  invoice_revenue: number;
  revenue: number;
  previous_revenue: number;
  growth_percent: number;
  order_count: number;
  invoice_count: number;
}

export function computeTrends(
  current: TrendBucketInput[],
  previous: TrendBucketInput[],
): {
  rows: TrendRow[];
  summary: { current_revenue: number; previous_revenue: number; growth_percent: number; order_count: number; invoice_count: number };
} {
  const rows: TrendRow[] = current.map((cur, idx) => {
    const prev = previous[idx];
    const orderRev = round2(Number(cur.order_revenue ?? 0));
    const invRev = round2(Number(cur.invoice_revenue ?? 0));
    const revenue = round2(invRev > 0 ? invRev : orderRev);
    const prevOrder = round2(Number(prev?.order_revenue ?? 0));
    const prevInv = round2(Number(prev?.invoice_revenue ?? 0));
    const previous_revenue = round2(prevInv > 0 ? prevInv : prevOrder);
    return {
      period: cur.period,
      order_revenue: orderRev,
      invoice_revenue: invRev,
      revenue,
      previous_revenue,
      growth_percent: growthPercent(revenue, previous_revenue),
      order_count: Number(cur.order_count ?? 0),
      invoice_count: Number(cur.invoice_count ?? 0),
    };
  });

  const current_revenue = round2(rows.reduce((s, r) => s + r.revenue, 0));
  const prevFromRows = round2(rows.reduce((s, r) => s + r.previous_revenue, 0));
  const extraPrev = round2(
    previous.slice(rows.length).reduce((s, p) => {
      const o = Number(p.order_revenue ?? 0);
      const i = Number(p.invoice_revenue ?? 0);
      return s + (i > 0 ? i : o);
    }, 0),
  );
  const previous_revenue = round2(prevFromRows + extraPrev);
  return {
    rows,
    summary: {
      current_revenue,
      previous_revenue,
      growth_percent: growthPercent(current_revenue, previous_revenue),
      order_count: rows.reduce((s, r) => s + r.order_count, 0),
      invoice_count: rows.reduce((s, r) => s + r.invoice_count, 0),
    },
  };
}

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return round2(sorted[mid]);
  return round2((sorted[mid - 1] + sorted[mid]) / 2);
}

export interface FunnelOrderRow {
  id: string;
  state: string;
  amount_total: number | string;
  created_at: string | Date;
  sent_at?: string | Date | null;
  confirmed_at?: string | Date | null;
  invoiced_at?: string | Date | null;
  paid_at?: string | Date | null;
}

export interface FunnelStage {
  stage: 'created' | 'sent' | 'confirmed' | 'invoiced' | 'paid';
  label: string;
  count: number;
  value: number;
  conversion_percent: number;
  drop_off_percent: number;
  median_days: number | null;
}

const daysBetween = (a: string | Date | null | undefined, b: string | Date | null | undefined): number | null => {
  if (!a || !b) return null;
  const ms = new Date(b).getTime() - new Date(a).getTime();
  if (!Number.isFinite(ms)) return null;
  return Math.max(0, round2(ms / 86_400_000));
};

export function computeFunnel(orders: FunnelOrderRow[]): { stages: FunnelStage[]; overall_conversion_percent: number } {
  const active = orders.filter((o) => o.state !== 'cancel');
  const isSent = (o: FunnelOrderRow) => o.state === 'sent' || o.state === 'sale' || o.state === 'done' || !!o.sent_at;
  const isConfirmed = (o: FunnelOrderRow) => o.state === 'sale' || o.state === 'done' || !!o.confirmed_at;
  const isInvoiced = (o: FunnelOrderRow) => isConfirmed(o) && !!o.invoiced_at;
  const isPaid = (o: FunnelOrderRow) => isInvoiced(o) && !!o.paid_at;

  const createdRows = active;
  const sentRows = active.filter(isSent);
  const confirmedRows = active.filter(isConfirmed);
  const invoicedRows = active.filter(isInvoiced);
  const paidRows = active.filter(isPaid);

  const sentDays = sentRows.map((o) => daysBetween(o.created_at, o.sent_at ?? o.confirmed_at)).filter((d): d is number => d !== null);
  const confirmDays = confirmedRows.map((o) => daysBetween(o.sent_at ?? o.created_at, o.confirmed_at)).filter((d): d is number => d !== null);
  const invoiceDays = invoicedRows.map((o) => daysBetween(o.confirmed_at, o.invoiced_at)).filter((d): d is number => d !== null);
  const paidDays = paidRows.map((o) => daysBetween(o.invoiced_at, o.paid_at)).filter((d): d is number => d !== null);

  const raw: { stage: FunnelStage['stage']; label: string; rows: FunnelOrderRow[]; days: number | null }[] = [
    { stage: 'created', label: 'Quotations Created', rows: createdRows, days: null },
    { stage: 'sent', label: 'Sent', rows: sentRows, days: median(sentDays) },
    { stage: 'confirmed', label: 'Confirmed', rows: confirmedRows, days: median(confirmDays) },
    { stage: 'invoiced', label: 'Invoiced', rows: invoicedRows, days: median(invoiceDays) },
    { stage: 'paid', label: 'Paid', rows: paidRows, days: median(paidDays) },
  ];

  const baseCount = raw[0].rows.length;
  const stages: FunnelStage[] = raw.map((s, idx) => {
    const count = s.rows.length;
    const prevCount = idx === 0 ? count : raw[idx - 1].rows.length;
    const value = round2(s.rows.reduce((sum, r) => sum + Number(r.amount_total ?? 0), 0));
    const conversion_percent = baseCount === 0 ? 0 : round2((count / baseCount) * 100);
    const drop_off_percent = idx === 0 || prevCount === 0 ? 0 : round2(((prevCount - count) / prevCount) * 100);
    return {
      stage: s.stage,
      label: s.label,
      count,
      value,
      conversion_percent,
      drop_off_percent,
      median_days: s.days,
    };
  });

  return {
    stages,
    overall_conversion_percent: baseCount === 0 ? 0 : round2((paidRows.length / baseCount) * 100),
  };
}

export type AgingBucket = 'current' | '1_30' | '31_60' | '61_90' | '90_plus';

const utcDayMs = (d: string | Date): number => {
  const iso = d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10);
  const [y, m, day] = iso.split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, day || 1);
};

export function agingBucket(dueDate: string | Date | null | undefined, invoiceDate: string | Date, asOf: string | Date): AgingBucket {
  const ref = dueDate || invoiceDate;
  const days = Math.floor((utcDayMs(asOf) - utcDayMs(ref)) / 86_400_000);
  if (days <= 0) return 'current';
  if (days <= 30) return '1_30';
  if (days <= 60) return '31_60';
  if (days <= 90) return '61_90';
  return '90_plus';
}

export interface AgedInvoiceInput {
  customer_id: string;
  customer_name: string;
  due_date?: string | Date | null;
  invoice_date: string | Date;
  amount_residual: number | string;
}

export interface AgedCustomerRow {
  customer_id: string;
  customer_name: string;
  current: number;
  d1_30: number;
  d31_60: number;
  d61_90: number;
  d90_plus: number;
  total: number;
  invoice_count: number;
}

export function computeAgedReceivables(
  invoices: AgedInvoiceInput[],
  asOf: string | Date,
): { rows: AgedCustomerRow[]; totals: Omit<AgedCustomerRow, 'customer_id' | 'customer_name'> } {
  const map = new Map<string, AgedCustomerRow>();
  for (const inv of invoices) {
    const residual = round2(Number(inv.amount_residual ?? 0));
    if (residual <= 0) continue;
    const key = inv.customer_id;
    let row = map.get(key);
    if (!row) {
      row = {
        customer_id: inv.customer_id,
        customer_name: inv.customer_name,
        current: 0,
        d1_30: 0,
        d31_60: 0,
        d61_90: 0,
        d90_plus: 0,
        total: 0,
        invoice_count: 0,
      };
      map.set(key, row);
    }
    const bucket = agingBucket(inv.due_date, inv.invoice_date, asOf);
    if (bucket === 'current') row.current = round2(row.current + residual);
    else if (bucket === '1_30') row.d1_30 = round2(row.d1_30 + residual);
    else if (bucket === '31_60') row.d31_60 = round2(row.d31_60 + residual);
    else if (bucket === '61_90') row.d61_90 = round2(row.d61_90 + residual);
    else row.d90_plus = round2(row.d90_plus + residual);
    row.total = round2(row.total + residual);
    row.invoice_count += 1;
  }

  const rows = [...map.values()].sort((a, b) => b.total - a.total);
  const totals = {
    current: round2(rows.reduce((s, r) => s + r.current, 0)),
    d1_30: round2(rows.reduce((s, r) => s + r.d1_30, 0)),
    d31_60: round2(rows.reduce((s, r) => s + r.d31_60, 0)),
    d61_90: round2(rows.reduce((s, r) => s + r.d61_90, 0)),
    d90_plus: round2(rows.reduce((s, r) => s + r.d90_plus, 0)),
    total: round2(rows.reduce((s, r) => s + r.total, 0)),
    invoice_count: rows.reduce((s, r) => s + r.invoice_count, 0),
  };
  return { rows, totals };
}

export function productMargin(revenue: number, cost: number | null): { margin: number | null; margin_percent: number | null } {
  if (cost === null || !Number.isFinite(cost)) return { margin: null, margin_percent: null };
  const rev = round2(revenue);
  const c = round2(cost);
  const margin = round2(rev - c);
  const margin_percent = rev > 0 ? round2((margin / rev) * 100) : 0;
  return { margin, margin_percent };
}
