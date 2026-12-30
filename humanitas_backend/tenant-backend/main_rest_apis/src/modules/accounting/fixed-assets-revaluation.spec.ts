import 'reflect-metadata';
import type { DatabaseService } from '../database/database.service';
import type { LedgerService } from './ledger.service';
import { AccountingService } from './accounting.service';
import { FixedAssetsService } from './fixed-assets.service';
import { cents } from './accounting.rules';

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

const scope: Route[] = [
  [/FROM users WHERE id = \$1/, () => [{ company_id: 'c1' }]],
  [/FROM user_company_access WHERE user_id = \$1/, () => [{ company_id: 'c1', is_default: true }]],
  [/FROM companies WHERE COALESCE\(is_active, true\) LIMIT 2/, () => [{ id: 'c1' }]],
];

function assetRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'A1', code: 'AST/2026/0001', name: 'Truck', state: 'running',
    cost: '100000', salvage_value: '10000', revaluation_surplus: '0',
    opening_depreciation: '0', posted_depreciation: '20000',
    asset_account_id: 'PPE', depreciation_account_id: 'ACC_DEP', expense_account_id: 'EXP',
    journal_code: 'MISC', company_id: 'c1', branch_id: 'b1',
    ...overrides,
  };
}

const ctx = { tenantId: 't', user: { sub: 'u1', permissions: ['manage_fixed_assets'] }, companyHeader: 'c1' } as never;

function build(conn: ReturnType<typeof fakeConn>) {
  const ledger = {
    defaults: jest.fn().mockResolvedValue({
      asset_gain: 'GAIN', asset_loss: 'LOSS', revaluation_surplus: 'SURPLUS',
      impairment_loss: 'IMPAIR', receivable: 'AR', payable: 'AP',
    }),
    record: jest.fn().mockResolvedValue('E1'),
  };
  const accounting = new AccountingService(
    { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService,
    ledger as unknown as LedgerService,
  );
  const svc = new FixedAssetsService(accounting, ledger as unknown as LedgerService, {} as DatabaseService);
  return { svc, ledger };
}

const balanced = (lines: { debit: number; credit: number }[]) =>
  lines.reduce((s, l) => s + cents(l.debit) - cents(l.credit), 0) === 0;

describe('IAS 16 revaluation model', () => {
  it('upward revaluation without prior P&L loss goes entirely to OCI', async () => {
    const conn = fakeConn([...scope,
      [/FROM account_assets/, () => [assetRow()]],
      [/SUM\(pnl_delta\)/, () => [{ unreversed_pl: '0' }]],
      [/UPDATE account_assets/, () => []],
      [/INSERT INTO account_asset_revaluations/, () => []],
    ]);
    const { svc, ledger } = build(conn);
    await svc.revalueAsset(ctx, 'A1', { date: '2026-06-30', new_cost: 120000, kind: 'revaluation' });
    const lines = ledger.record.mock.calls[0][1].lines;
    expect(lines).toEqual([
      expect.objectContaining({ account_id: 'PPE', debit: 20000, credit: 0 }),
      expect.objectContaining({ account_id: 'SURPLUS', debit: 0, credit: 20000 }),
    ]);
    expect(balanced(lines)).toBe(true);
    const updateCall = conn.calls.find((c) => c.sql.includes('UPDATE account_assets'));
    expect(updateCall!.params[3]).toBe(20000); // surplusDelta (cents) / 100 = decimal 20,000
  });

  it('upward revaluation reverses prior P&L loss first (IAS 16.39)', async () => {
    const conn = fakeConn([...scope,
      [/FROM account_assets/, () => [assetRow({ revaluation_surplus: '0' })]],
      [/SUM\(pnl_delta\)/, () => [{ unreversed_pl: '5000' }]],
      [/UPDATE account_assets/, () => []],
      [/INSERT INTO account_asset_revaluations/, () => []],
    ]);
    const { svc, ledger } = build(conn);
    await svc.revalueAsset(ctx, 'A1', { date: '2026-06-30', new_cost: 120000, kind: 'revaluation' });
    const lines = ledger.record.mock.calls[0][1].lines;
    // diff = 20,000. Prior P&L loss = 5,000. So 5,000 to P&L (gain), 15,000 to OCI.
    expect(lines).toEqual(expect.arrayContaining([
      expect.objectContaining({ account_id: 'PPE', debit: 20000, credit: 0 }),
      expect.objectContaining({ account_id: 'GAIN', debit: 0, credit: 5000 }),
      expect.objectContaining({ account_id: 'SURPLUS', debit: 0, credit: 15000 }),
    ]));
    expect(balanced(lines)).toBe(true);
    const insertCall = conn.calls.find((c) => c.sql.includes('INSERT INTO account_asset_revaluations'));
    // pnl_delta: 5000 (reversing 5000 of prior P&L loss)
    expect(insertCall!.params[10]).toBe(5000);
  });

  it('upward revaluation fully reversed through P&L when prior loss exceeds increase', async () => {
    const conn = fakeConn([...scope,
      [/FROM account_assets/, () => [assetRow({ cost: '80000', revaluation_surplus: '0' })]],
      [/SUM\(pnl_delta\)/, () => [{ unreversed_pl: '30000' }]],
      [/UPDATE account_assets/, () => []],
      [/INSERT INTO account_asset_revaluations/, () => []],
    ]);
    const { svc, ledger } = build(conn);
    await svc.revalueAsset(ctx, 'A1', { date: '2026-06-30', new_cost: 90000, kind: 'revaluation' });
    const lines = ledger.record.mock.calls[0][1].lines;
    // diff = 10,000. Prior P&L loss = 30,000. All 10,000 goes to P&L, nothing to OCI.
    expect(lines).toEqual([
      expect.objectContaining({ account_id: 'PPE', debit: 10000, credit: 0 }),
      expect.objectContaining({ account_id: 'GAIN', debit: 0, credit: 10000 }),
    ]);
    expect(balanced(lines)).toBe(true);
    const updateCall = conn.calls.find((c) => c.sql.includes('UPDATE account_assets'));
    expect(updateCall!.params[3]).toBe(0); // no surplus change
  });

  it('downward revaluation first reduces surplus, excess to P&L', async () => {
    const conn = fakeConn([...scope,
      [/FROM account_assets/, () => [assetRow({ revaluation_surplus: '8000' })]],
      [/UPDATE account_assets/, () => []],
      [/INSERT INTO account_asset_revaluations/, () => []],
    ]);
    const { svc, ledger } = build(conn);
    await svc.revalueAsset(ctx, 'A1', { date: '2026-06-30', new_cost: 85000, kind: 'revaluation' });
    const lines = ledger.record.mock.calls[0][1].lines;
    // diff = -15,000. Existing surplus = 8,000. 8,000 from OCI, 7,000 to P&L.
    expect(lines).toEqual(expect.arrayContaining([
      expect.objectContaining({ account_id: 'PPE', debit: 0, credit: 15000 }),
      expect.objectContaining({ account_id: 'SURPLUS', debit: 8000, credit: 0 }),
      expect.objectContaining({ account_id: 'LOSS', debit: 7000, credit: 0 }),
    ]));
    expect(balanced(lines)).toBe(true);
  });
});

describe('IAS 36 impairment', () => {
  it('impairment reduces surplus first, excess to P&L impairment loss account', async () => {
    const conn = fakeConn([...scope,
      [/FROM account_assets/, () => [assetRow({ revaluation_surplus: '5000' })]],
      [/UPDATE account_assets/, () => []],
      [/INSERT INTO account_asset_revaluations/, () => []],
    ]);
    const { svc, ledger } = build(conn);
    await svc.revalueAsset(ctx, 'A1', { date: '2026-06-30', new_cost: 80000, kind: 'impairment' });
    const lines = ledger.record.mock.calls[0][1].lines;
    // diff = -20,000. Surplus = 5,000. 5,000 from OCI, 15,000 to P&L via impairment account.
    expect(lines).toEqual(expect.arrayContaining([
      expect.objectContaining({ account_id: 'PPE', debit: 0, credit: 20000 }),
      expect.objectContaining({ account_id: 'SURPLUS', debit: 5000, credit: 0 }),
      expect.objectContaining({ account_id: 'IMPAIR', debit: 15000, credit: 0 }),
    ]));
    expect(balanced(lines)).toBe(true);
  });

  it('impairment without prior surplus goes entirely to P&L', async () => {
    const conn = fakeConn([...scope,
      [/FROM account_assets/, () => [assetRow()]],
      [/UPDATE account_assets/, () => []],
      [/INSERT INTO account_asset_revaluations/, () => []],
    ]);
    const { svc, ledger } = build(conn);
    await svc.revalueAsset(ctx, 'A1', { date: '2026-06-30', new_cost: 90000, kind: 'impairment' });
    const lines = ledger.record.mock.calls[0][1].lines;
    // diff = -10,000. No surplus. All to P&L.
    expect(lines).toEqual([
      expect.objectContaining({ account_id: 'PPE', debit: 0, credit: 10000 }),
      expect.objectContaining({ account_id: 'IMPAIR', debit: 10000, credit: 0 }),
    ]);
    expect(balanced(lines)).toBe(true);
  });

  it('impairment test returns no impairment when recoverable >= carrying', async () => {
    const conn = fakeConn([...scope,
      [/FROM account_assets/, () => [assetRow()]],
    ]);
    const { svc } = build(conn);
    const r = await svc.impairmentTest(ctx, 'A1', { date: '2026-06-30', recoverable_amount: 85000 });
    expect(r).toMatchObject({ impaired: false, carrying_amount: 80000, impairment_loss: 0 });
  });

  it('impairment refuses an upward adjustment', async () => {
    const conn = fakeConn([...scope,
      [/FROM account_assets/, () => [assetRow()]],
      [/UPDATE account_assets/, () => []],
      [/INSERT INTO account_asset_revaluations/, () => []],
    ]);
    const { svc } = build(conn);
    await expect(svc.revalueAsset(ctx, 'A1', { date: '2026-06-30', new_cost: 110000, kind: 'impairment' })).rejects.toThrow(/reduce the carrying amount/);
  });
});
