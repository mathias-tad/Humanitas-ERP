/**
 * Pure arithmetic for Sales Commission & Representative Performance (featureslist §4).
 * No database or NestJS imports; every monetary amount / percentage is rounded to 2 decimals.
 */

export type CommissionBasis = 'invoiced_revenue' | 'paid_revenue' | 'gross_margin';
export type CommissionPeriodType = 'monthly' | 'quarterly';

export interface CommissionTier {
  min_amount: number;
  max_amount: number | null;
  rate_percent: number;
}

export interface CategoryAccelerator {
  category_id: string;
  category_name?: string;
  multiplier: number;
}

export interface SplitInput {
  user_id: string;
  role_label?: string;
  split_percent: number;
}

export interface LeaderboardEntryInput {
  user_id: string;
  user_name: string;
  revenue: number;
  margin: number;
  quota_amount: number;
  commission_earned: number;
  payout_status?: string;
}

export interface LeaderboardEntry extends LeaderboardEntryInput {
  quota_attainment_percent: number;
  rank: number;
}

export const round2 = (n: number): number =>
  Math.round((n + (n >= 0 ? 1e-9 : -1e-9)) * 100) / 100;

/**
 * Validate order commission splits: 1..5 unique users, each > 0, summing to 100%.
 */
export function validateSplits(splits: SplitInput[]): { ok: true } | { ok: false; error: string } {
  if (!Array.isArray(splits) || splits.length === 0) {
    return { ok: false, error: 'At least one commission recipient is required' };
  }
  if (splits.length > 5) {
    return { ok: false, error: 'A sales order can have at most 5 commission split recipients' };
  }
  const seen = new Set<string>();
  let total = 0;
  for (const s of splits) {
    if (!s.user_id) return { ok: false, error: 'Each split row must specify a salesperson' };
    if (seen.has(s.user_id)) return { ok: false, error: 'Duplicate salesperson in commission split' };
    seen.add(s.user_id);
    const pct = Number(s.split_percent);
    if (!Number.isFinite(pct) || pct <= 0 || pct > 100) {
      return { ok: false, error: 'Each split percentage must be between 0 and 100' };
    }
    total += pct;
  }
  if (Math.abs(round2(total) - 100) > 0.01) {
    return { ok: false, error: `Commission splits must add up to 100% (got ${round2(total)}%)` };
  }
  return { ok: true };
}

/**
 * A plan's tiers: 1 to 10 bands from 0 upwards, in order, without gaps or overlaps, rates 0-100%,
 * only the last one open-ended. Returns the problem, or null when they are fine.
 */
export function validateTiers(tiers: unknown): string | null {
  if (!Array.isArray(tiers) || tiers.length === 0) return 'A plan needs at least one tier';
  if (tiers.length > 10) return 'A plan can have at most 10 tiers';
  let expectedMin = 0;
  for (let i = 0; i < tiers.length; i++) {
    const t = tiers[i] as Partial<CommissionTier> | null;
    const min = Number(t?.min_amount);
    const rate = Number(t?.rate_percent);
    const max = t?.max_amount == null ? null : Number(t.max_amount);
    if (!Number.isFinite(min) || Math.abs(min - expectedMin) > 0.005) {
      return i === 0 ? 'The first tier starts at 0' : `Tier ${i + 1} must start where tier ${i} ends (${expectedMin})`;
    }
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) return `Tier ${i + 1}: the rate is between 0 and 100%`;
    if (max === null) {
      if (i !== tiers.length - 1) return 'Only the last tier can be open-ended';
    } else {
      if (!Number.isFinite(max) || max <= min) return `Tier ${i + 1}: "up to" must be above "from"`;
      expectedMin = max;
    }
  }
  return null;
}

/**
 * Progressive marginal tiered commission over a period total.
 * Example: 0-100,000 at 2%, >100,000 at 3% on 150,000 -> 100,000*2% + 50,000*3% = 3,500.
 * Negative bases (credit note net) use the lowest positive tier rate proportionally.
 */
export function applyTieredRate(baseAmount: number, tiers: CommissionTier[]): { commission: number; effectiveRatePercent: number } {
  const base = round2(baseAmount);
  if (!tiers.length || base === 0) return { commission: 0, effectiveRatePercent: 0 };

  const sorted = [...tiers]
    .map((t) => ({
      min: Math.max(0, Number(t.min_amount) || 0),
      max: t.max_amount == null ? null : Number(t.max_amount),
      rate: Math.max(0, Number(t.rate_percent) || 0),
    }))
    .sort((a, b) => a.min - b.min);

  if (base < 0) {
    const rate = sorted[0]?.rate ?? 0;
    return { commission: round2((base * rate) / 100), effectiveRatePercent: round2(rate) };
  }

  let totalCommission = 0;
  for (const tier of sorted) {
    if (base <= tier.min) continue;
    const upper = tier.max == null ? base : Math.min(base, tier.max);
    const slice = Math.max(0, upper - tier.min);
    totalCommission += (slice * tier.rate) / 100;
  }
  const commission = round2(totalCommission);
  const effectiveRatePercent = base > 0 ? round2((commission / base) * 100) : 0;
  return { commission, effectiveRatePercent };
}

/**
 * Incremental commission for a single line given cumulative prior base in the period.
 * Ensures per-line commissions sum to the exact period progressive tiered total.
 */
export function incrementalTieredCommission(
  priorCumulativeBase: number,
  deltaBase: number,
  tiers: CommissionTier[],
): { commission: number; effectiveRatePercent: number } {
  if (deltaBase === 0 || !tiers.length) return { commission: 0, effectiveRatePercent: 0 };
  const before = applyTieredRate(priorCumulativeBase, tiers).commission;
  const after = applyTieredRate(priorCumulativeBase + deltaBase, tiers).commission;
  const commission = round2(after - before);
  const effectiveRatePercent = deltaBase !== 0 ? round2((Math.abs(commission) / Math.abs(deltaBase)) * 100) : 0;
  return { commission, effectiveRatePercent };
}

export function categoryAccelerator(categoryId: string | null | undefined, accelerators: CategoryAccelerator[]): number {
  if (!categoryId || !Array.isArray(accelerators) || accelerators.length === 0) return 1;
  const match = accelerators.find((a) => a.category_id === categoryId);
  const m = Number(match?.multiplier);
  return Number.isFinite(m) && m > 0 ? round2(m) : 1;
}

export function computeSplitShare(amount: number, splitPercent: number): number {
  return round2(amount * (splitPercent / 100));
}

export function quotaAttainmentPercent(achieved: number, quota: number): number {
  if (!Number.isFinite(quota) || quota <= 0) return 0;
  return round2((achieved / quota) * 100);
}

export function rankLeaderboard(entries: LeaderboardEntryInput[]): LeaderboardEntry[] {
  const sorted = [...entries].sort((a, b) => {
    if (b.revenue !== a.revenue) return b.revenue - a.revenue;
    if (b.commission_earned !== a.commission_earned) return b.commission_earned - a.commission_earned;
    return a.user_name.localeCompare(b.user_name);
  });
  return sorted.map((e, idx) => ({
    ...e,
    revenue: round2(e.revenue),
    margin: round2(e.margin),
    quota_amount: round2(e.quota_amount),
    commission_earned: round2(e.commission_earned),
    quota_attainment_percent: quotaAttainmentPercent(e.revenue, e.quota_amount),
    rank: idx + 1,
  }));
}

export function periodBounds(periodKey: string, periodType: CommissionPeriodType): { start_date: string; end_date: string } | null {
  if (periodType === 'monthly') {
    const m = /^(\d{4})-(\d{2})$/.exec(periodKey);
    if (!m) return null;
    const year = Number(m[1]);
    const month = Number(m[2]);
    if (month < 1 || month > 12) return null;
    const start = new Date(Date.UTC(year, month - 1, 1));
    const end = new Date(Date.UTC(year, month, 0));
    return { start_date: start.toISOString().slice(0, 10), end_date: end.toISOString().slice(0, 10) };
  }
  const q = /^(\d{4})-Q([1-4])$/.exec(periodKey);
  if (!q) return null;
  const year = Number(q[1]);
  const quarter = Number(q[2]);
  const startMonth = (quarter - 1) * 3;
  const start = new Date(Date.UTC(year, startMonth, 1));
  const end = new Date(Date.UTC(year, startMonth + 3, 0));
  return { start_date: start.toISOString().slice(0, 10), end_date: end.toISOString().slice(0, 10) };
}
