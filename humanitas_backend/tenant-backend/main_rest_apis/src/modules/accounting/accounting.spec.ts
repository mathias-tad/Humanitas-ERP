import * as fs from 'fs';
import * as path from 'path';
import {
  ACCOUNT_TYPES, advanceDate, cents, entryName, entryProblem, fiscalYearStart, fromCents, isProfitAndLoss, normalizeLines, normalSide,
  postingDate, reverseLines, signedBalance,
} from './accounting.rules';
import { DEFAULT_ACCOUNT_KEYS, ET_CHART, ET_JOURNALS } from './chart-template';
import { ALL_ACCOUNTING_PERMISSIONS, ACCOUNTING_ADMIN_ONLY_PERMISSIONS, ACCOUNTING_MANAGER_PERMISSIONS } from './accounting.permissions';
import { PERMISSION_CATALOG } from '../roles/permission-catalog';
import {
  billLines, customerPaymentLines, invoiceLines, paymentTarget, UnbalancedDocument, vendorPaymentLines, type Accounts,
} from '../invoicing-account/invoicing-account.rules';

const A = Object.fromEntries(Object.keys(DEFAULT_ACCOUNT_KEYS).map((k) => [k, `acc-${k}`])) as unknown as Accounts;
const sum = (lines: { debit: number; credit: number }[], side: 'debit' | 'credit') => lines.reduce((s, l) => s + cents(l[side]), 0);
const on = (lines: { account_id: string; debit: number; credit: number }[], key: string) => {
  const l = lines.filter((x) => x.account_id === `acc-${key}`);
  return fromCents(l.reduce((s, x) => s + cents(x.debit) - cents(x.credit), 0));
};

describe('Accounting rules', () => {
  it('counts money in cents', () => {
    expect(cents('0.1') + cents('0.2')).toBe(30);
    expect(cents(1.005)).toBe(101);
    expect(cents(-2.5)).toBe(-250);
    expect(() => cents('abc')).toThrow();
    expect(fromCents(123456)).toBe('1234.56');
  });

  it('accepts only balanced entries with two lines or more', () => {
    expect(entryProblem([{ account_id: 'a', debit: 10, credit: 0 }])).toMatch(/two lines/);
    expect(entryProblem([{ account_id: 'a', debit: 10, credit: 0 }, { account_id: 'b', debit: 0, credit: 9.99 }])).toMatch(/differ by 0.01/);
    expect(entryProblem([{ account_id: 'a', debit: 10, credit: 10 }, { account_id: 'b', debit: 0, credit: 0 }])).toMatch(/either a debit or a credit/);
    expect(entryProblem([{ account_id: 'a', debit: 0, credit: 0 }, { account_id: 'b', debit: 0, credit: 0 }])).toMatch(/no amount/);
    expect(entryProblem([{ account_id: 'a', debit: 0.1, credit: 0 }, { account_id: 'a', debit: 0.2, credit: 0 }, { account_id: 'b', debit: 0, credit: 0.3 }])).toBeNull();
  });

  it('drops zero lines, turns negatives around and merges equal lines', () => {
    const out = normalizeLines([
      { account_id: 'a', debit: 5, credit: 0 },
      { account_id: 'a', debit: 5, credit: 0 },
      { account_id: 'b', debit: -10, credit: 0 },
      { account_id: 'c', debit: 0, credit: 0 },
    ]);
    expect(out).toEqual([
      { account_id: 'a', partner_id: null, tax_code: null, label: null, debit: 10, credit: 0 },
      { account_id: 'b', partner_id: null, tax_code: null, label: null, debit: 0, credit: 10 },
    ]);
  });

  it('reverses by swapping sides', () => {
    expect(reverseLines([{ account_id: 'a', debit: 3, credit: 0 }])).toEqual([{ account_id: 'a', debit: 0, credit: 3 }]);
  });

  it('numbers entries per journal and year', () => {
    expect(entryName('SAL', 2026, 7)).toBe('SAL/2026/00007');
  });

  it('knows the Ethiopian fiscal year (ends 7 July) and other year ends', () => {
    expect(fiscalYearStart('2026-12-19', 7, 7)).toBe('2026-07-08');
    expect(fiscalYearStart('2026-07-07', 7, 7)).toBe('2025-07-08');
    expect(fiscalYearStart('2026-07-08', 7, 7)).toBe('2026-07-08');
    expect(fiscalYearStart('2026-03-01', 12, 31)).toBe('2026-01-01');
    expect(fiscalYearStart('2024-03-01', 2, 31)).toBe('2024-03-01');
  });

  it('moves a date in a locked period to the first open day', () => {
    expect(postingDate('2026-12-10', '2026-12-15')).toBe('2026-12-16');
    expect(postingDate('2026-12-16', '2026-12-15')).toBe('2026-12-16');
    expect(postingDate('2026-12-31', '2026-12-31')).toBe('2027-01-01');
    expect(postingDate('2026-12-10', null)).toBe('2026-12-10');
  });

  it('advances a date by frequency', () => {
    expect(advanceDate('2026-01-15', 'daily')).toBe('2026-01-16');
    expect(advanceDate('2026-01-15', 'weekly')).toBe('2026-01-22');
    expect(advanceDate('2026-01-15', 'monthly')).toBe('2026-02-15');
    expect(advanceDate('2026-01-31', 'monthly')).toBe('2026-03-03');
    expect(advanceDate('2026-10-15', 'quarterly')).toBe('2027-01-15');
    expect(advanceDate('2026-01-15', 'yearly')).toBe('2027-01-15');
  });

  it('knows each account type\'s side and statement', () => {
    expect(normalSide('asset_receivable')).toBe('debit');
    expect(normalSide('expense_direct_cost')).toBe('debit');
    expect(normalSide('liability_payable')).toBe('credit');
    expect(normalSide('income')).toBe('credit');
    expect(isProfitAndLoss('income_other')).toBe(true);
    expect(isProfitAndLoss('equity_unaffected')).toBe(false);
    expect(signedBalance('income', 0, 150)).toBe(150);
    expect(signedBalance('asset_cash', 100, 150)).toBe(-50);
  });
});

describe('Ethiopian chart template', () => {
  it('has unique codes and valid types', () => {
    const codes = ET_CHART.map((a) => a.code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const a of ET_CHART) expect(ACCOUNT_TYPES).toContain(a.type);
  });

  it('has every default account and every journal account', () => {
    const codes = new Set(ET_CHART.map((a) => a.code));
    for (const code of Object.values(DEFAULT_ACCOUNT_KEYS)) expect(codes.has(code)).toBe(true);
    for (const j of ET_JOURNALS) if (j.account) expect(codes.has(j.account)).toBe(true);
    expect(ET_CHART.find((a) => a.code === DEFAULT_ACCOUNT_KEYS.receivable)?.type).toBe('asset_receivable');
    expect(ET_CHART.find((a) => a.code === DEFAULT_ACCOUNT_KEYS.payable)?.type).toBe('liability_payable');
    expect(ET_CHART.filter((a) => a.type === 'equity_unaffected')).toHaveLength(1);
  });

  it('has the journals the bridges post to', () => {
    const journals = ET_JOURNALS.map((j) => j.code);
    for (const mode of ['CASH', 'Telebirr', 'M-Pesa', 'Store Credit', 'Local Bank Transfer', 'CHEQUE', 'Card']) {
      expect(journals).toContain(paymentTarget(mode).journal);
    }
    expect(journals).toEqual(expect.arrayContaining(['SAL', 'PUR', 'MISC']));
  });
});

describe('Accounting permissions', () => {
  it('are all in the Access Control catalog under Accounting', () => {
    for (const p of ALL_ACCOUNTING_PERMISSIONS) {
      const entry = PERMISSION_CATALOG.find((c) => c.id === p);
      expect(entry).toBeDefined();
      expect(entry!.module).toBe('accounting');
    }
  });

  it('keep settings, chart changes and deletions with administrators', () => {
    expect(ACCOUNTING_MANAGER_PERMISSIONS).not.toContain('manage_accounting_settings');
    expect(ACCOUNTING_ADMIN_ONLY_PERMISSIONS).toContain('delete_journal_entries');
    expect(ACCOUNTING_ADMIN_ONLY_PERMISSIONS).toContain('manage_fiscal_periods');
    expect(ACCOUNTING_ADMIN_ONLY_PERMISSIONS).toContain('view_accounting_audit_log');
  });

  it('includes recurring, fiscal period and audit log permissions', () => {
    expect(ALL_ACCOUNTING_PERMISSIONS).toContain('manage_recurring_entries');
    expect(ALL_ACCOUNTING_PERMISSIONS).toContain('manage_fiscal_periods');
    expect(ALL_ACCOUNTING_PERMISSIONS).toContain('view_accounting_audit_log');
    expect(ACCOUNTING_MANAGER_PERMISSIONS).toContain('manage_recurring_entries');
  });

  it('includes multi-currency, analytics, budget and bridge permissions', () => {
    expect(ALL_ACCOUNTING_PERMISSIONS).toContain('manage_payment_terms');
    expect(ALL_ACCOUNTING_PERMISSIONS).toContain('run_fx_revaluation');
    expect(ALL_ACCOUNTING_PERMISSIONS).toContain('manage_analytic_accounting');
    expect(ALL_ACCOUNTING_PERMISSIONS).toContain('manage_accounting_budgets');
    expect(ALL_ACCOUNTING_PERMISSIONS).toContain('view_budget_vs_actual_report');
    expect(ALL_ACCOUNTING_PERMISSIONS).toContain('manage_payroll_bridge');
    expect(ACCOUNTING_ADMIN_ONLY_PERMISSIONS).toContain('run_fx_revaluation');
    expect(ACCOUNTING_ADMIN_ONLY_PERMISSIONS).toContain('manage_payroll_bridge');
    expect(ACCOUNTING_MANAGER_PERMISSIONS).toContain('manage_payment_terms');
    expect(ACCOUNTING_MANAGER_PERMISSIONS).toContain('manage_analytic_accounting');
  });

  it('protect every endpoint with an accounting permission and the module', () => {
    for (const file of ['accounting.controller.ts', 'analytic.controller.ts', '../invoicing-account/invoicing-account.controller.ts']) {
      const src = fs.readFileSync(path.join(__dirname, file), 'utf8');
      expect(src).toContain("@RequireModule('accounting')");
      const routes = (src.match(/@(Get|Post|Patch|Put|Delete)\(/g) ?? []).length;
      const guards = (src.match(/@RequirePermissions\(/g) ?? []).length;
      expect(guards).toBe(routes);
    }
  });
});

describe('Invoicing documents in the ledger', () => {
  const groups = [
    { tax_code: 'VAT15', net: '900.00', excise: '0', tax: '135.00' },
    { tax_code: 'TOT2', net: '500.00', excise: '50.00', tax: '11.00' },
    { tax_code: 'VATEX', net: '100.00', excise: '0', tax: '0' },
  ];
  const inv = { name: 'INV/1', document_type: 'INV', customer_id: 'c1', amount_total: '1696.00', amount_vat_withheld: '67.50', amount_due: '1628.50' };

  it('posts an invoice: receivable and withheld VAT against income, excise, VAT and turnover tax', () => {
    const l = invoiceLines(inv, groups, A);
    expect(sum(l, 'debit')).toBe(sum(l, 'credit'));
    expect(on(l, 'receivable')).toBe('1628.50');
    expect(on(l, 'vat_withheld_receivable')).toBe('67.50');
    expect(on(l, 'income')).toBe('-1500.00');
    expect(on(l, 'excise_payable')).toBe('-50.00');
    expect(on(l, 'vat_output')).toBe('-135.00');
    expect(on(l, 'tot_payable')).toBe('-11.00');
    expect(l.every((x) => x.partner_id === 'c1')).toBe(true);
  });

  it('posts a credit note the other way round', () => {
    const l = invoiceLines({ ...inv, document_type: 'CRE' }, groups, A);
    expect(on(l, 'receivable')).toBe('-1628.50');
    expect(on(l, 'income')).toBe('1500.00');
  });

  it('refuses a document whose total does not match its lines', () => {
    expect(() => invoiceLines({ ...inv, amount_due: '1628.49' }, groups, A)).toThrow(UnbalancedDocument);
  });

  it('posts a vendor bill: expense with turnover tax, input VAT, payable and tax withheld', () => {
    const l = billLines(
      { name: 'BILL/1', vendor_id: 'v1', amount_total: '2420.00', amount_withholding: '60.00', amount_due: '2360.00' },
      [{ tax_code: 'VAT15', net: '2000', excise: 0, tax: '300' }, { tax_code: 'TOT10', net: '100', excise: 0, tax: '10' }, { tax_code: 'VAT0', net: '10', excise: 0, tax: '0' }],
      A,
    );
    expect(sum(l, 'debit')).toBe(sum(l, 'credit'));
    expect(on(l, 'expense')).toBe('2120.00');
    expect(on(l, 'vat_input')).toBe('300.00');
    expect(on(l, 'payable')).toBe('-2360.00');
    expect(on(l, 'withholding_payable')).toBe('-60.00');
  });

  it('posts payments to cash, bank, mobile money or customer credit', () => {
    expect(on(customerPaymentLines({ name: 'P', amount: '10', payment_mode: 'CASH', document_type: 'INV', customer_id: 'c' }, A), 'cash')).toBe('10.00');
    expect(on(customerPaymentLines({ name: 'P', amount: '10', payment_mode: 'Telebirr', document_type: 'INV', customer_id: 'c' }, A), 'mobile_money')).toBe('10.00');
    expect(on(customerPaymentLines({ name: 'P', amount: '10', payment_mode: 'Store Credit', document_type: 'INV', customer_id: 'c' }, A), 'customer_credit')).toBe('10.00');
    const refund = customerPaymentLines({ name: 'R', amount: '10', payment_mode: 'CHEQUE', document_type: 'CRE', customer_id: 'c' }, A);
    expect(on(refund, 'bank')).toBe('-10.00');
    expect(on(refund, 'receivable')).toBe('10.00');
    const v = vendorPaymentLines({ name: 'BP', amount: '2360', payment_mode: 'Local Bank Transfer', vendor_id: 'v' }, A);
    expect(on(v, 'payable')).toBe('2360.00');
    expect(on(v, 'bank')).toBe('-2360.00');
  });
});

describe('Journal entries list and detail', () => {
  // The web and the app show an entry's total from amount_total (it showed 0.00 when the server sent
  // only the stored amount); it is worked out from the entry's lines, so drafts show theirs too.
  const { AccountingService, ENTRY_TOTAL_SQL } = jest.requireActual('./accounting.service') as typeof import('./accounting.service');
  const ctx = { tenantId: 't', user: { id: 'u' } } as never;
  const scope = { canSeeAll: true, ownCompanyId: null, companyIds: null, branchIds: null };
  const svc = () => {
    const calls: string[] = [];
    const conn = {
      query: async (sql: string) => {
        calls.push(sql);
        if (/COUNT\(\*\)/.test(sql)) return [{ total: 1 }];
        if (/FROM journal_items i JOIN account_accounts/.test(sql)) return [];
        return [{ id: 'e1', entry_date: '2026-12-27', amount: '0', amount_total: '1150.00', company_id: null, branch_id: null }];
      },
    };
    const s = new AccountingService({} as never, {} as never);
    jest.spyOn(s, 'open').mockResolvedValue({ conn: conn as never, scope: scope as never });
    return { s, calls };
  };

  it('sends each entry with its total from its lines', async () => {
    expect(ENTRY_TOTAL_SQL).toBe('(SELECT COALESCE(SUM(i.debit), 0) FROM journal_items i WHERE i.entry_id = e.id)');
    const { s, calls } = svc();
    const list = await s.listEntries(ctx, {} as never);
    expect(calls.find((c) => /FROM journal_entries e\s+JOIN/.test(c))).toContain(`${ENTRY_TOTAL_SQL} AS amount_total`);
    expect(list.data[0].amount_total).toBe('1150.00');
  });

  it('opens an entry with the same total', async () => {
    const { s, calls } = svc();
    await s.getEntry(ctx, 'e1');
    expect(calls.find((c) => /WHERE e.id = \$1/.test(c))).toContain(`${ENTRY_TOTAL_SQL} AS amount_total`);
  });
});
