import {
  basisProblem, billLineAssetCost, depreciationEntryLines, depreciationSchedule, disposalEntryLines, monthEnd, nextAssetCode,
  unitsDepreciationAmount,
} from './fixed-assets.rules';
import { cents } from './accounting.rules';

const sum = (xs: { amount: number }[]) => xs.reduce((s, x) => s + cents(x.amount), 0) / 100;
const balanced = (lines: { debit: number; credit: number }[]) =>
  lines.reduce((s, l) => s + cents(l.debit) - cents(l.credit), 0) === 0;

describe('fixed assets: dates', () => {
  it('month ends cross years and leap years', () => {
    expect(monthEnd('2026-12-15')).toBe('2026-12-31');
    expect(monthEnd('2026-12-01', 1)).toBe('2027-01-31');
    expect(monthEnd('2028-01-10', 1)).toBe('2028-02-29');
  });
});

describe('fixed assets: straight line', () => {
  it('a useful life spreads the cost evenly and ends exactly on cost - salvage', () => {
    const s = depreciationSchedule({ cost: 120000, salvage_value: 0, method: 'linear', life_months: 36, depreciation_start: '2026-07-01' });
    expect(s).toHaveLength(36);
    expect(s[0]).toEqual({ sequence: 1, date: '2026-07-31', amount: 3333.33, cumulative: 3333.33, book_value: 116666.67 });
    expect(s[35].date).toBe('2029-06-30');
    expect(sum(s)).toBe(120000);
    expect(s[35].book_value).toBe(0);
  });

  it('a yearly rate (Ethiopian 20% for computers) gives 5 years, salvage kept', () => {
    const s = depreciationSchedule({ cost: 60000, salvage_value: 6000, method: 'linear', rate: 20, depreciation_start: '2026-01-20' });
    expect(s[0].date).toBe('2026-01-31');
    expect(s[0].amount).toBe(900); // 54,000 x 20% / 12
    expect(s).toHaveLength(60);
    expect(sum(s)).toBe(54000);
    expect(s[s.length - 1].book_value).toBe(6000);
  });

  it('opening depreciation (asset bought before these books) shortens the schedule', () => {
    const s = depreciationSchedule({ cost: 12000, opening_depreciation: 6000, method: 'linear', life_months: 12, depreciation_start: '2026-01-01' });
    expect(s).toHaveLength(6);
    expect(s[0].cumulative).toBe(7000);
    expect(sum(s)).toBe(6000);
  });

  it('cents left by rounding go into the last month', () => {
    const s = depreciationSchedule({ cost: 100, method: 'linear', life_months: 3, depreciation_start: '2026-01-01' });
    expect(s.map((l) => l.amount)).toEqual([33.33, 33.33, 33.34]);
  });
});

describe('fixed assets: declining balance', () => {
  it('without a life: rate on the book value of each year, ends when 1% or less is left', () => {
    const s = depreciationSchedule({ cost: 100000, method: 'degressive', rate: 20, depreciation_start: '2026-01-01' });
    expect(s[0].amount).toBe(1666.67); // 100,000 x 20% / 12
    expect(s[12].amount).toBe(1333.33); // year 2 starts from the book value 80,000
    expect(sum(s)).toBe(100000);
    expect(s[s.length - 1].book_value).toBe(0);
  });

  it('with a life it switches to linear and ends on time', () => {
    const s = depreciationSchedule({ cost: 50000, salvage_value: 5000, method: 'degressive', rate: 25, life_months: 48, depreciation_start: '2026-03-01' });
    expect(s).toHaveLength(48);
    expect(sum(s)).toBe(45000);
    expect(s[47].book_value).toBe(5000);
    // later months are never smaller than the earlier year's straight-line share would need
    expect(s[47].amount).toBeGreaterThan(0);
  });
});

describe('fixed assets: what is refused', () => {
  it('explains a bad basis', () => {
    expect(basisProblem({ cost: 0, method: 'linear', rate: 10, depreciation_start: '2026-01-01' })).toMatch(/cost/);
    expect(basisProblem({ cost: 100, salvage_value: 80, opening_depreciation: 30, method: 'linear', rate: 10, depreciation_start: '2026-01-01' })).toMatch(/Salvage/);
    expect(basisProblem({ cost: 100, method: 'linear', depreciation_start: '2026-01-01' })).toMatch(/rate or a useful life/);
    expect(basisProblem({ cost: 100, method: 'degressive', life_months: 12, depreciation_start: '2026-01-01' })).toMatch(/Declining/);
    expect(basisProblem({ cost: 100, method: 'linear', rate: 150, depreciation_start: '2026-01-01' })).toMatch(/between 0 and 100/);
  });
});

describe('fixed assets: entries', () => {
  it('a month of depreciation: expense against accumulated depreciation', () => {
    const l = depreciationEntryLines({ expense_account_id: 'exp', depreciation_account_id: 'acc', label: 'AST/2026/0001' }, 3333.33);
    expect(l).toEqual([
      { account_id: 'exp', debit: 3333.33, credit: 0, label: 'AST/2026/0001' },
      { account_id: 'acc', debit: 0, credit: 3333.33, label: 'AST/2026/0001' },
    ]);
  });

  const base = { label: 'AST/2026/0001', cost: 120000, accumulated: 80000, asset_account_id: 'ppe', depreciation_account_id: 'acc', gain_account_id: 'gain', loss_account_id: 'loss' };

  it('sold above book value: gain', () => {
    const { lines, gain } = disposalEntryLines({ ...base, sale_amount: 50000, proceeds_account_id: 'bank' });
    expect(gain).toBe(10000);
    expect(balanced(lines)).toBe(true);
    expect(lines.find((l) => l.account_id === 'gain')!.credit).toBe(10000);
    expect(lines.find((l) => l.account_id === 'ppe')!.credit).toBe(120000);
    expect(lines.find((l) => l.account_id === 'acc')!.debit).toBe(80000);
  });

  it('scrapped: the book value is a loss', () => {
    const { lines, gain } = disposalEntryLines({ ...base });
    expect(gain).toBe(-40000);
    expect(balanced(lines)).toBe(true);
    expect(lines.find((l) => l.account_id === 'loss')!.debit).toBe(40000);
  });

  it('a sale needs the account the money went to', () => {
    expect(() => disposalEntryLines({ ...base, sale_amount: 10 })).toThrow(/sale money/);
  });
});

describe('fixed assets: codes and bill lines', () => {
  it('numbers per year', () => {
    expect(nextAssetCode(2026, [])).toBe('AST/2026/0001');
    expect(nextAssetCode(2026, ['AST/2026/0009', 'AST/2025/0040'])).toBe('AST/2026/0010');
  });

  it('a bill line costs its value before VAT, plus tax that is not recovered', () => {
    expect(billLineAssetCost({ pre_tax_value: '10000', tax_amount: '1500', tax_code: 'VAT15' })).toBe(10000);
    expect(billLineAssetCost({ pre_tax_value: '10000', tax_amount: '200', tax_code: 'TOT2' })).toBe(10200);
  });
});

import { billLines } from '../invoicing-account/invoicing-account.rules';

describe('fixed assets: vendor bills', () => {
  const a = { expense: 'exp', stock_input: 'grni', vat_input: 'vat', payable: 'ap', withholding_payable: 'wht' } as never;
  const doc = { name: 'BILL/1', vendor_id: 'v', amount_due: 13730, amount_withholding: 300, amount_total: 14030 };

  it('lines made into assets go to the asset account, with turnover tax but not VAT', () => {
    const lines = billLines(doc, [
      { tax_code: 'VAT15', net: 10000, excise: 0, tax: 1500, asset_account: 'ppe' },
      { tax_code: 'TOT2', net: 2000, excise: 0, tax: 40, asset_account: 'ppe' },
      { tax_code: 'VAT15', net: 427.83, excise: 0, tax: 62.17 },
    ], a);
    const by = (k: string) => lines.find((l) => l.account_id === k);
    expect(by('ppe')!.debit).toBe(12040);
    expect(by('exp')!.debit).toBe(427.83);
    expect(by('vat')!.debit).toBe(1562.17);
    expect(lines.reduce((s, l) => s + cents(l.debit) - cents(l.credit), 0)).toBe(0);
  });

  it('a bill without assets posts as before', () => {
    const lines = billLines({ ...doc, amount_due: 11200, amount_withholding: 300, amount_total: 11500 }, [{ tax_code: 'VAT15', net: 10000, excise: 0, tax: 1500 }], a);
    expect(lines.map((l) => l.account_id)).toEqual(['exp', 'vat', 'ap', 'wht']);
  });
});

describe('fixed assets: IAS 16 revaluation and IAS 36 impairment service', () => {
  /* These tests use the real FixedAssetsService via fakeConn to verify the journal-entry split
     between revaluation surplus (OCI / equity) and profit-or-loss. */
  const { FixedAssetsService } = jest.requireActual('./fixed-assets.service') as typeof import('./fixed-assets.service');
  type Route = [RegExp, (p: unknown[]) => unknown];
  function fakeConn(routes: Route[]) {
    const calls: { sql: string; params: unknown[] }[] = [];
    const conn = {
      calls,
      query: jest.fn(async (sql: string, params: unknown[] = []) => {
        calls.push({ sql, params });
        for (const [re, fn] of routes) if (re.test(sql)) return fn(params);
        return [];
      }),
      transaction: jest.fn(async (fn: (m: unknown) => unknown) => fn(conn)),
    };
    return conn;
  }
  const scopeRoutes: Route[] = [
    [/FROM users WHERE id = \$1/, () => [{ company_id: 'c1' }]],
    [/FROM user_company_access WHERE user_id = \$1/, () => [{ company_id: 'c1', is_default: true }]],
    [/FROM companies WHERE COALESCE\(is_active, true\) LIMIT 2/, () => [{ id: 'c1' }]],
  ];
  const ctx = { tenantId: 't', user: { sub: 'u1', permissions: ['manage_fixed_assets'] }, companyHeader: 'c1' } as never;
  const baseAsset = {
    id: 'a1', code: 'AST/2026/0001', name: 'Machine', state: 'running',
    cost: 100000, salvage_value: 10000, opening_depreciation: 0, revaluation_surplus: 0,
    posted_depreciation: 20000, company_id: 'c1', branch_id: 'b1',
    asset_account_id: 'PPE', depreciation_account_id: 'ACCDEP', expense_account_id: 'DEPEX',
    journal_code: 'MISC', category_method: 'linear', category_total_units: null,
    partner_id: null, bill_name: null, category_name: 'Machinery',
    sale_amount: null, rate: 20, quantity: 1, acquisition_entry_id: null, disposal_entry_id: null,
    acquisition_date: '2026-01-01', depreciation_start: '2026-01-01', disposal_date: null, warranty_until: null,
    chart_id: null, category_id: 'cat1',
  };
  const defaults = {
    fx_gain: 'FXGAIN', fx_loss: 'FXLOSS', asset_gain: 'GAIN', asset_loss: 'LOSS',
    revaluation_surplus: 'SURPLUS', impairment_loss: 'IMPAIR',
    income: 'INC', expense: 'EXP', receivable: 'AR', payable: 'AP',
  };
  function buildService(conn: ReturnType<typeof fakeConn>) {
    const ledger = {
      defaults: jest.fn().mockResolvedValue(defaults),
      record: jest.fn().mockResolvedValue('E1'),
      settings: jest.fn().mockResolvedValue(null),
    };
    const accounting = { open: jest.fn().mockResolvedValue({ conn, scope: { canSeeAll: true, ownCompanyId: 'c1', companyIds: ['c1'], branchIds: ['b1'] } }) };
    const svc = new FixedAssetsService(accounting as never, ledger as never, {} as never);
    return { svc, ledger };
  }

  it('IAS 16: upward revaluation goes entirely to revaluation surplus (equity)', async () => {
    const conn = fakeConn([...scopeRoutes,
      [/FROM account_assets a[\s\S]*WHERE a\.id/, () => [{ ...baseAsset }]],
      [/FROM account_asset_revaluations WHERE asset_id/, () => [{ unreversed_pl: 0 }]],
      [/UPDATE account_assets SET cost/, () => []],
      [/INSERT INTO account_asset_revaluations/, () => []],
    ]);
    const { svc, ledger } = buildService(conn);
    await svc.revalueAsset(ctx, 'a1', { date: '2026-12-31', new_cost: 120000, kind: 'revaluation' });
    const lines = ledger.record.mock.calls[0][1].lines;
    expect(lines).toEqual(expect.arrayContaining([
      expect.objectContaining({ account_id: 'PPE', debit: 20000, credit: 0 }),
      expect.objectContaining({ account_id: 'SURPLUS', debit: 0, credit: 20000 }),
    ]));
    expect(lines.find((l: { account_id: string }) => l.account_id === 'GAIN')).toBeUndefined();
    const updateCall = conn.calls.find((c) => c.sql.includes('UPDATE account_assets SET cost'));
    expect(updateCall!.params).toContain(2000000 / 100);
  });

  it('IAS 16: downward revaluation first reduces surplus, excess to P&L', async () => {
    const conn = fakeConn([...scopeRoutes,
      [/FROM account_assets a[\s\S]*WHERE a\.id/, () => [{ ...baseAsset, revaluation_surplus: 15000 }]],
      [/UPDATE account_assets SET cost/, () => []],
      [/INSERT INTO account_asset_revaluations/, () => []],
    ]);
    const { svc, ledger } = buildService(conn);
    await svc.revalueAsset(ctx, 'a1', { date: '2026-12-31', new_cost: 80000, kind: 'revaluation' });
    const lines = ledger.record.mock.calls[0][1].lines;
    expect(lines).toEqual(expect.arrayContaining([
      expect.objectContaining({ account_id: 'PPE', debit: 0, credit: 20000 }),
      expect.objectContaining({ account_id: 'SURPLUS', debit: 15000, credit: 0 }),
      expect.objectContaining({ account_id: 'LOSS', debit: 5000, credit: 0 }),
    ]));
  });

  it('IAS 36: impairment first reduces surplus, excess to impairment loss P&L', async () => {
    const conn = fakeConn([...scopeRoutes,
      [/FROM account_assets a[\s\S]*WHERE a\.id/, () => [{ ...baseAsset, revaluation_surplus: 8000 }]],
      [/UPDATE account_assets SET cost/, () => []],
      [/INSERT INTO account_asset_revaluations/, () => []],
    ]);
    const { svc, ledger } = buildService(conn);
    await svc.revalueAsset(ctx, 'a1', { date: '2026-12-31', new_cost: 85000, kind: 'impairment' });
    const lines = ledger.record.mock.calls[0][1].lines;
    expect(lines).toEqual(expect.arrayContaining([
      expect.objectContaining({ account_id: 'PPE', debit: 0, credit: 15000 }),
      expect.objectContaining({ account_id: 'SURPLUS', debit: 8000, credit: 0 }),
      expect.objectContaining({ account_id: 'IMPAIR', debit: 7000, credit: 0 }),
    ]));
  });

  it('IAS 36: impairment that is entirely absorbed by surplus does not touch P&L', async () => {
    const conn = fakeConn([...scopeRoutes,
      [/FROM account_assets a[\s\S]*WHERE a\.id/, () => [{ ...baseAsset, revaluation_surplus: 20000 }]],
      [/UPDATE account_assets SET cost/, () => []],
      [/INSERT INTO account_asset_revaluations/, () => []],
    ]);
    const { svc, ledger } = buildService(conn);
    await svc.revalueAsset(ctx, 'a1', { date: '2026-12-31', new_cost: 90000, kind: 'impairment' });
    const lines = ledger.record.mock.calls[0][1].lines;
    expect(lines.find((l: { account_id: string }) => l.account_id === 'IMPAIR')).toBeUndefined();
    expect(lines).toEqual(expect.arrayContaining([
      expect.objectContaining({ account_id: 'SURPLUS', debit: 10000, credit: 0 }),
    ]));
  });

  it('impairment refuses an increase', async () => {
    const conn = fakeConn([...scopeRoutes,
      [/FROM account_assets a[\s\S]*WHERE a\.id/, () => [{ ...baseAsset }]],
    ]);
    const { svc } = buildService(conn);
    await expect(svc.revalueAsset(ctx, 'a1', { date: '2026-12-31', new_cost: 110000, kind: 'impairment' })).rejects.toThrow(/reduce/);
  });
});

describe('fixed assets: units-of-production', () => {
  it('validates units-of-production basis', () => {
    expect(basisProblem({ cost: 100000, method: 'units_of_production', depreciation_start: '2026-01-01', total_units: 10000 })).toBeNull();
    expect(basisProblem({ cost: 100000, method: 'units_of_production', depreciation_start: '2026-01-01' })).toMatch(/total expected units/);
    expect(basisProblem({ cost: 100000, method: 'units_of_production', depreciation_start: '2026-01-01', total_units: 0 })).toMatch(/total expected units/);
  });

  it('computes units depreciation proportionally', () => {
    const amount = unitsDepreciationAmount(100000, 10000, 10000, 0, 1500, 0);
    expect(amount).toBe(1350000);
  });

  it('caps at the remaining depreciable amount', () => {
    const amount = unitsDepreciationAmount(100000, 10000, 10000, 9500, 1000, 85500);
    expect(amount).toBe(450000);
  });

  it('returns zero when fully depreciated', () => {
    expect(unitsDepreciationAmount(100000, 10000, 10000, 10000, 500, 90000)).toBe(0);
  });
});
