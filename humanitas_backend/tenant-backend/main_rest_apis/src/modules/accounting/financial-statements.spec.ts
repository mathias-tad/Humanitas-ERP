import { buildBalanceSheet, buildProfitAndLoss, profitOf, type AccountBalance } from './financial-statements.rules';

const acc = (code: string, account_type: string, balance: number): AccountBalance => ({ account_id: `id-${code}`, code, name: `Account ${code}`, account_type, balance });

describe('Financial statements', () => {
  // A year of activity: sales 100,000; cost of sales 60,000; other income 5,000; expenses 20,000; depreciation 3,000.
  const year = [
    acc('4000', 'income', -10_000_000),
    acc('5000', 'expense_direct_cost', 6_000_000),
    acc('4900', 'income_other', -500_000),
    acc('6000', 'expense', 2_000_000),
    acc('6800', 'expense_depreciation', 300_000),
    acc('6100', 'expense', 0),
  ];

  it('builds the statement of profit or loss with gross profit and profit for the period', () => {
    const pl = buildProfitAndLoss(year, null);
    const sec = Object.fromEntries(pl.sections.map((s) => [s.key, s.total]));
    expect(sec).toEqual({ revenue: '100000.00', cost_of_sales: '60000.00', other_income: '5000.00', operating_expenses: '20000.00', depreciation: '3000.00' });
    expect(pl.totals.map((t) => [t.key, t.amount])).toEqual([['gross_profit', '40000.00'], ['profit', '22000.00']]);
    expect(pl.consistent).toBe(true);
    expect(profitOf(year)).toBe(2_200_000);
    // Zero accounts are hidden unless asked for.
    expect(pl.sections.find((s) => s.key === 'operating_expenses')!.lines.map((l) => l.code)).toEqual(['6000']);
    expect(buildProfitAndLoss(year, null, false).sections.find((s) => s.key === 'operating_expenses')!.lines).toHaveLength(2);
  });

  it('shows a comparison period side by side, including accounts used in only one of them', () => {
    const last = [acc('4000', 'income', -8_000_000), acc('6200', 'expense', 1_000_000)];
    const pl = buildProfitAndLoss(year, last);
    const ops = pl.sections.find((s) => s.key === 'operating_expenses')!;
    expect(ops.lines.map((l) => [l.code, l.amount, l.compare])).toEqual([['6000', '20000.00', '0.00'], ['6200', '0.00', '10000.00']]);
    expect(pl.totals[1]).toEqual({ key: 'profit', label: 'Profit for the period', amount: '22000.00', compare: '70000.00' });
  });

  it('a loss is negative', () => {
    const pl = buildProfitAndLoss([acc('4000', 'income', -100_000), acc('6000', 'expense', 250_000)], null);
    expect(pl.totals[1].amount).toBe('-1500.00');
  });

  it('builds a balanced statement of financial position with retained earnings and the year profit', () => {
    // Opening: capital 50,000 in the bank. Earlier year profit 10,000 (still in income/expense accounts).
    // This year: profit 22,000 (above). Receivable 30,000, payable 8,000, equipment 20,000.
    const earlier = [acc('4000', 'income', -1_500_000), acc('6000', 'expense', 500_000)];
    const merge = (rows: AccountBalance[][]) => {
      const m = new Map<string, AccountBalance>();
      for (const r of rows.flat()) { const x = m.get(r.code); m.set(r.code, x ? { ...x, balance: x.balance + r.balance } : { ...r }); }
      return [...m.values()];
    };
    const pnlAll = merge([year, earlier]);
    const plTotal = pnlAll.reduce((s, r) => s + r.balance, 0); // debit minus credit of all P&L = -3,200,000
    const bsRows = [
      acc('1100', 'asset_cash', 0), acc('1200', 'asset_receivable', 3_000_000), acc('1500', 'asset_fixed', 2_000_000),
      acc('2000', 'liability_payable', -800_000), acc('3000', 'equity', -5_000_000), acc('3999', 'equity_unaffected', 0),
      acc('9000', 'off_balance', 123),
    ];
    // Make the ledger balance: cash is whatever is left.
    const others = [...bsRows, ...pnlAll].reduce((s, r) => s + (r.account_type === 'off_balance' ? 0 : r.balance), 0);
    bsRows[0] = acc('1100', 'asset_cash', -others);
    expect(plTotal).toBe(-3_200_000);

    const bs = buildBalanceSheet({ all: [...bsRows, ...pnlAll], currentYear: year }, null);
    const sec = Object.fromEntries(bs.sections.map((s) => [s.key, s.total]));
    expect(sec.current_assets).toBe(fromC(-others + 3_000_000));
    expect(sec.non_current_assets).toBe('20000.00');
    expect(sec.current_liabilities).toBe('8000.00');
    expect(sec.equity).toBe('82000.00');
    const eq = bs.sections.find((s) => s.key === 'equity')!.lines;
    expect(eq.map((l) => [l.name, l.amount])).toEqual([
      ['Account 3000', '50000.00'],
      ['Retained earnings (earlier years)', '10000.00'],
      ['Profit for the current year', '22000.00'],
    ]);
    expect(bs.balanced).toBe(true);
    expect(bs.difference).toBe('0.00');
    // Off-balance accounts and P&L accounts never show on the statement.
    expect(bs.sections.flatMap((s) => s.lines).some((l) => l.code === '9000' || l.code === '4000')).toBe(false);
  });

  it('reports a difference when the balances do not add up', () => {
    const bs = buildBalanceSheet({ all: [acc('1100', 'asset_cash', 1000)], currentYear: [] }, null);
    expect(bs.balanced).toBe(false);
    expect(bs.difference).toBe('10.00');
  });

  it('compares with an earlier date', () => {
    const now = { all: [acc('1100', 'asset_cash', 500_000), acc('3000', 'equity', -500_000)], currentYear: [] };
    const before = { all: [acc('1100', 'asset_cash', 300_000), acc('3000', 'equity', -300_000)], currentYear: [] };
    const bs = buildBalanceSheet(now, before);
    expect(bs.totals.find((t) => t.key === 'total_assets')).toEqual({ key: 'total_assets', label: 'Total assets', amount: '5000.00', compare: '3000.00' });
    expect(bs.balanced).toBe(true);
  });
});

const fromC = (c: number) => (c / 100).toFixed(2);
