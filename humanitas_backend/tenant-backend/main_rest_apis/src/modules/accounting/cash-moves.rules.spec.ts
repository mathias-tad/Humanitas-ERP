import { cashMoveLines, cashMoveProblem, overdrawnWarning, vatIncluded } from './cash-moves.rules';

const acc = (id: string, type: string, over: Record<string, unknown> = {}) => ({ id, code: id, name: `Account ${id}`, account_type: type, is_active: true, ...over });
const cash = acc('1010', 'asset_cash');
const bank = acc('1020', 'asset_cash');
const fuel = acc('6100', 'expense');
const base = { date: '2026-12-23' };

describe('internal transfers and petty cash', () => {
  it('a transfer moves money between two bank or cash accounts, without VAT', () => {
    expect(cashMoveProblem({ ...base, kind: 'transfer', amount: 5000, from: bank, to: cash })).toBeNull();
    expect(cashMoveProblem({ ...base, kind: 'transfer', amount: 5000, from: bank, to: bank })).toMatch(/another account/);
    expect(cashMoveProblem({ ...base, kind: 'transfer', amount: 5000, from: bank, to: fuel })).toMatch(/not a bank, cash/);
    expect(cashMoveProblem({ ...base, kind: 'transfer', amount: 5000, from: fuel, to: cash })).toMatch(/6100 Account 6100 is not a bank/);
    expect(cashMoveProblem({ ...base, kind: 'transfer', amount: 5000, tax_amount: 10, from: bank, to: cash })).toMatch(/no VAT/);
    expect(cashMoveProblem({ ...base, kind: 'transfer', amount: 0, from: bank, to: cash })).toMatch(/more than zero/);
    expect(cashMoveProblem({ ...base, kind: 'transfer', amount: 1.001, from: bank, to: cash })).toMatch(/2 decimals/);
    expect(cashMoveProblem({ ...base, kind: 'transfer', amount: 5, from: null, to: cash })).toMatch(/leaves/);
    expect(cashMoveProblem({ ...base, kind: 'transfer', amount: 5, from: bank, to: null })).toMatch(/goes to/);
    expect(cashMoveProblem({ ...base, kind: 'transfer', amount: 5, from: bank, to: acc('x', 'asset_cash', { is_active: false }) })).toMatch(/archived/);
  });

  it('a petty cash expense goes to an expense account, its VAT less than what was paid', () => {
    expect(cashMoveProblem({ ...base, kind: 'expense', amount: 1150, tax_amount: 150, from: cash, to: fuel })).toBeNull();
    expect(cashMoveProblem({ ...base, kind: 'expense', amount: 100, from: cash, to: bank })).toMatch(/not an expense account/);
    expect(cashMoveProblem({ ...base, kind: 'expense', amount: 100, tax_amount: 100, from: cash, to: fuel })).toMatch(/less than the amount/);
    expect(cashMoveProblem({ ...base, kind: 'expense', amount: 100, tax_amount: -1, from: cash, to: fuel })).toMatch(/negative/);
    expect(cashMoveProblem({ ...base, kind: 'expense', amount: 100, from: cash, to: acc('5100', 'expense_direct_cost') })).toBeNull();
    expect(cashMoveProblem({ kind: 'expense', amount: 100, from: cash, to: fuel, date: '23/12/2026' })).toMatch(/date/);
  });

  it('posts a balanced entry: transfer to <- from; expense net and VAT <- cash', () => {
    expect(cashMoveLines({ kind: 'transfer', amount: 5000, fromAccountId: 'bank', toAccountId: 'cash', label: 'Top-up' })).toEqual([
      { account_id: 'cash', debit: 5000, credit: 0, label: 'Top-up', partner_id: null },
      { account_id: 'bank', debit: 0, credit: 5000, label: 'Top-up', partner_id: null },
    ]);
    const e = cashMoveLines({ kind: 'expense', amount: 1150, tax_amount: 150, fromAccountId: 'cash', toAccountId: 'fuel', vatInputAccountId: 'vat', label: 'Fuel', partnerId: 'p' });
    expect(e).toEqual([
      { account_id: 'fuel', debit: 1000, credit: 0, label: 'Fuel', partner_id: 'p' },
      { account_id: 'vat', debit: 150, credit: 0, label: 'VAT: Fuel', partner_id: 'p', tax_code: 'VAT15' },
      { account_id: 'cash', debit: 0, credit: 1150, label: 'Fuel', partner_id: 'p' },
    ]);
    expect(() => cashMoveLines({ kind: 'expense', amount: 115, tax_amount: 15, fromAccountId: 'c', toAccountId: 'f', label: 'x' })).toThrow(/input VAT account/);
    // a transfer ignores any VAT given
    expect(cashMoveLines({ kind: 'transfer', amount: 10, tax_amount: 3, fromAccountId: 'a', toAccountId: 'b', label: 'x' })[0].debit).toBe(10);
  });

  it('works out VAT included in a price and warns when an account would go below zero', () => {
    expect(vatIncluded(1150)).toBe(150);
    expect(vatIncluded('115.00')).toBe(15);
    expect(vatIncluded(100)).toBe(13.04);
    expect(overdrawnWarning(cash, 500, 200)).toBeNull();
    expect(overdrawnWarning(cash, 500, 500)).toBeNull();
    expect(overdrawnWarning(cash, 100, 250)).toBe('1010 Account 1010 shows -150.00 after this. If it really holds money, enter its opening balance.');
  });
});
