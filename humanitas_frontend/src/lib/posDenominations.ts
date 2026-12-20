import type { DenominationCount, PosDenomination } from '@/hooks/usePOS';

/** Denomination counts (label -> count) as the API stores them, and their total. */
export function denominationCountsToArray(counts: Record<string, number>, denominations: PosDenomination[]): DenominationCount[] {
  return denominations
    .filter((d) => (counts[d.label] || 0) > 0)
    .map((d) => ({ label: d.label, value: Number(d.value), count: counts[d.label] }));
}

export function denominationTotal(counts: Record<string, number>, denominations: PosDenomination[]): number {
  return denominations.reduce((sum, d) => sum + (counts[d.label] || 0) * Number(d.value), 0);
}
