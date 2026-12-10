import { describe, expect, it } from 'vitest';
import { filtersFor, heat, percent, pivotLabel, pivotMax, signedMoney, visibleReportTabs, type PivotReport } from './useInventoryReports';

describe('inventory report helpers', () => {
  const all = {
    warehouse_id: 'w', category_id: 'c', search: 'milk', at: '2026-01-31', group: 'category' as const, rows: 'product' as const, cols: 'month' as const,
    measure: 'value' as const, from: '2026-11-01', to: '2026-11-29', days: 60, cover: 120, within: 14, status: 'dead',
  };

  it('sends each report only the filters it uses', () => {
    expect(filtersFor('valuation', all)).toEqual({ warehouse_id: 'w', category_id: 'c', search: 'milk', group: 'category', at: '2026-01-31' });
    expect(filtersFor('moves', all)).toMatchObject({ rows: 'product', cols: 'month', measure: 'value', from: '2026-11-01', to: '2026-11-29' });
    expect(filtersFor('moves', all)).not.toHaveProperty('search');
    expect(filtersFor('slow-movers', all)).toMatchObject({ days: 60, cover: 120, status: 'dead' });
    expect(filtersFor('expiring', all)).toEqual({ warehouse_id: 'w', search: 'milk', within: 14, status: 'dead' });
    expect(filtersFor('stocktake-variance', all)).toEqual({ warehouse_id: 'w', from: '2026-11-01', to: '2026-11-29' });
    expect(filtersFor('cost-variances', all)).toEqual({ warehouse_id: 'w', category_id: 'c', from: '2026-11-01', to: '2026-11-29' });
    expect(filtersFor('valuation', { ...all, search: '', at: '' })).toMatchObject({ search: undefined, at: undefined });
  });

  it('labels pivot keys', () => {
    expect(pivotLabel('direction', 'in')).toBe('In');
    expect(pivotLabel('type', 'return_in')).toBe('Return in');
    expect(pivotLabel('month', '2026-11')).toBe('2026-11');
  });

  it('shades pivot cells against the largest', () => {
    const p: Pick<PivotReport, 'rows'> = { rows: [{ key: 'a', values: { x: 10, y: -40 }, total: -30 }, { key: 'b', values: { x: 20 }, total: 20 }] };
    expect(pivotMax(p)).toBe(40);
    expect(heat(10, 40)).toBe(25);
    expect(heat(-40, 40)).toBe(100);
    expect(heat(5, 0)).toBe(0);
  });

  it('shows accuracy as a percentage, or a dash when nothing was counted', () => {
    expect(percent(92.5)).toBe('92.5%');
    expect(percent(null)).toBe('—');
  });
});

describe('cost variances', () => {
  it('shows the Cost variances tab only to people who may see stock values', () => {
    expect(visibleReportTabs(true)).toContain('cost-variances');
    expect(visibleReportTabs(false)).not.toContain('cost-variances');
    expect(visibleReportTabs(false)).toContain('valuation');
  });

  it('signs a variance: paid more is +, paid less is −', () => {
    const f = (n: number) => n.toFixed(2);
    expect(signedMoney(12.5, f)).toBe('+12.50');
    expect(signedMoney(-3, f)).toBe('−3.00');
    expect(signedMoney(0, f)).toBe('0.00');
  });
});
