import { describe, expect, it } from 'vitest';
import {
  accountNormalBalance,
  accountingSourceLink,
  checkEntryGridBalance,
  comparisonRange,
  defaultReportRange,
  formatEtb,
  normalSide,
  oneYearEarlier,
  validateReportRange,
} from './useAccounting';

describe('accounting helpers', () => {
  it('formats ETB amounts with thousands separators and 2 decimals', () => {
    expect(formatEtb('1234567.50')).toBe('1,234,567.50 ETB');
    expect(formatEtb(-450.25)).toBe('-450.25 ETB');
    expect(formatEtb('0.00', false)).toBe('0.00');
    expect(formatEtb(null)).toBe('0.00 ETB');
  });

  it('computes account balance on the account normal side', () => {
    expect(normalSide('asset_cash')).toBe('debit');
    expect(normalSide('expense_direct_cost')).toBe('debit');
    expect(normalSide('liability_payable')).toBe('credit');
    expect(normalSide('income')).toBe('credit');

    expect(accountNormalBalance('asset_cash', '5000.00', '1200.50')).toBe('3799.50');
    expect(accountNormalBalance('income', '100.00', '2500.00')).toBe('2400.00');
    expect(accountNormalBalance('liability_payable', '300.00', '100.00')).toBe('-200.00');
  });

  it('validates entry grid balance in cents', () => {
    expect(checkEntryGridBalance([])).toMatchObject({
      balanced: false,
      totalDebit: '0.00',
      totalCredit: '0.00',
      problem: 'An entry needs at least two lines',
    });

    expect(
      checkEntryGridBalance([
        { account_id: 'a1', debit: 100.1, credit: 0 },
        { account_id: 'a2', debit: 0, credit: 100 },
      ]),
    ).toMatchObject({
      balanced: false,
      totalDebit: '100.10',
      totalCredit: '100.00',
      difference: '0.10',
    });

    expect(
      checkEntryGridBalance([
        { account_id: 'a1', debit: 100, credit: 50 },
        { account_id: 'a2', debit: 0, credit: 50 },
      ]),
    ).toMatchObject({
      balanced: false,
      problem: 'A line can have either a debit or a credit, not both',
    });

    expect(
      checkEntryGridBalance([
        { account_id: 'a1', debit: '1500.25', credit: 0 },
        { account_id: 'a2', debit: 0, credit: '1000.00' },
        { account_id: 'a3', debit: 0, credit: '500.25' },
      ]),
    ).toEqual({
      totalDebit: '1500.25',
      totalCredit: '1500.25',
      difference: '0.00',
      balanced: true,
      problem: null,
    });
  });

  it('builds and validates report date ranges', () => {
    expect(defaultReportRange('2026-12-19')).toEqual({ from: '2026-01-01', to: '2026-12-19' });
    expect(validateReportRange('2026-01-01', '2026-12-19')).toBeNull();
    expect(validateReportRange('2026-12-20', '2026-12-19')).toBe('Start date cannot be after end date');
    expect(validateReportRange('bad', '2026-12-19')).toBe('Dates must be YYYY-MM-DD');
  });

  it('maps source documents to Invoicing routes', () => {
    expect(accountingSourceLink('invoice', 'inv-1')).toBe('/invoicing/invoices/inv-1');
    expect(accountingSourceLink('vendor_bill', 'bill-1')).toBe('/invoicing/bills/bill-1');
    expect(accountingSourceLink('invoice_payment', 'p-1')).toBe('/invoicing/invoices');
    expect(accountingSourceLink(null, null)).toBeNull();
  });

  it('builds comparison periods for the profit and loss and the balance sheet', () => {
    expect(comparisonRange({ from: '2026-12-01', to: '2026-12-31' }, 'previous_period')).toEqual({ from: '2026-10-31', to: '2026-11-30' });
    expect(comparisonRange({ from: '2026-07-08', to: '2027-07-07' }, 'previous_year')).toEqual({ from: '2025-07-08', to: '2026-07-07' });
    expect(comparisonRange({ from: '2024-02-29', to: '2024-02-29' }, 'previous_year')).toEqual({ from: '2023-02-28', to: '2023-02-28' });
    expect(comparisonRange({ from: '2026-12-01', to: '2026-12-31' }, 'none')).toBeNull();
    expect(comparisonRange({ from: '2026-12-31', to: '2026-12-01' }, 'previous_period')).toBeNull();
    expect(oneYearEarlier('2026-12-19')).toBe('2025-12-19');
  });
});
