import 'reflect-metadata';
import type { DatabaseService } from '../database/database.service';
import type { LedgerService } from './ledger.service';
import { AccountingService } from './accounting.service';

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
const ctx = { tenantId: 't', user: { sub: 'u1', permissions: ['run_fx_revaluation'] }, companyHeader: 'c1' } as never;
function build(conn: ReturnType<typeof fakeConn>) {
  const ledger = {
    defaults: jest.fn().mockResolvedValue({ fx_gain: 'GAIN', fx_loss: 'LOSS', income: 'INC', expense: 'EXP', receivable: 'AR', payable: 'AP' }),
    record: jest.fn().mockResolvedValue('E1'),
    reverse: jest.fn().mockResolvedValue('REV1'),
  };
  const svc = new AccountingService({ getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService, ledger as unknown as LedgerService);
  return { svc, ledger };
}
const dto = { date: '2026-12-31', rate_date: '2026-12-31' };

describe('FX revaluation', () => {
  it('posts foreign balance x rate minus book value on the revalued account against FX gain/loss', async () => {
    const conn = fakeConn([...scope,
      // A USD receivable of 100 booked at 50 (5,000 ETB) and a USD payable of -40 booked at 55 (-2,200 ETB).
      [/GROUP BY i.account_id/, () => [
        { account_id: 'AR-USD', currency: 'USD', account_code: '1210', account_name: 'Receivable USD', foreign_balance: '100', book_balance: '5000' },
        { account_id: 'AP-USD', currency: 'USD', account_code: '2110', account_name: 'Payable USD', foreign_balance: '-40', book_balance: '-2200' },
      ]],
      [/FROM currency_exchange_rates/, () => [{ rate: '57.25' }]],
      [/INSERT INTO account_fx_revaluations/, (p) => [{ id: 'R1', gain_amount: p[4], loss_amount: p[5] }]],
    ]);
    const { svc, ledger } = build(conn);
    const r = await svc.runFxRevaluation(ctx, dto);
    // 100 x 57.25 = 5,725 -> gain 725 on AR; -40 x 57.25 = -2,290 -> loss 90 on AP.
    const lines = ledger.record.mock.calls[0][1].lines;
    expect(lines).toEqual(expect.arrayContaining([
      expect.objectContaining({ account_id: 'AR-USD', debit: 725, credit: 0 }),
      expect.objectContaining({ account_id: 'AP-USD', debit: 0, credit: 90 }),
      expect.objectContaining({ account_id: 'GAIN', debit: 0, credit: 725 }),
      expect.objectContaining({ account_id: 'LOSS', debit: 90, credit: 0 }),
    ]));
    const debit = lines.reduce((s: number, l: { debit: number }) => s + l.debit, 0);
    const credit = lines.reduce((s: number, l: { credit: number }) => s + l.credit, 0);
    expect(debit).toBe(credit);
    expect(r).toMatchObject({ gain_amount: 725, loss_amount: 90 });
  });

  it('refuses without an exchange rate and posts nothing', async () => {
    const conn = fakeConn([...scope,
      [/GROUP BY i.account_id/, () => [{ account_id: 'AR-EUR', currency: 'EUR', foreign_balance: '10', book_balance: '600' }]],
    ]);
    const { svc, ledger } = build(conn);
    await expect(svc.runFxRevaluation(ctx, dto)).rejects.toThrow(/No exchange rate to ETB on or before 2026-12-31 for EUR/);
    expect(ledger.record).not.toHaveBeenCalled();
  });

  it('refuses a second run for the same day', async () => {
    const conn = fakeConn([...scope, [/FROM account_fx_revaluations WHERE date/, () => [{ id: 'R0' }]]]);
    const { svc, ledger } = build(conn);
    await expect(svc.runFxRevaluation(ctx, dto)).rejects.toThrow(/already posted/);
    expect(ledger.record).not.toHaveBeenCalled();
  });

  it('auto-reverses the FX revaluation on the first of next month', async () => {
    const conn = fakeConn([...scope,
      [/GROUP BY i.account_id/, () => [
        { account_id: 'AR-USD', currency: 'USD', account_code: '1210', account_name: 'Receivable USD', foreign_balance: '100', book_balance: '5000' },
      ]],
      [/FROM currency_exchange_rates/, () => [{ rate: '57.25' }]],
      [/INSERT INTO account_fx_revaluations/, (p) => [{ id: 'R1', reversal_entry_id: p[3], gain_amount: p[4], loss_amount: p[5] }]],  // params: date, rate_date, entryId, reversalId, gain, loss, ...
    ]);
    const { svc, ledger } = build(conn);
    await svc.runFxRevaluation(ctx, dto);
    expect(ledger.reverse).toHaveBeenCalledWith(
      expect.anything(), 'E1', '2027-01-01', expect.stringMatching(/Auto-reversal/), 'u1',
    );
    const insertCall = conn.calls.find((c) => c.sql.includes('INSERT INTO account_fx_revaluations'));
    expect(insertCall).toBeDefined();
    expect(insertCall!.params[3]).toBe('REV1');
  });
});
