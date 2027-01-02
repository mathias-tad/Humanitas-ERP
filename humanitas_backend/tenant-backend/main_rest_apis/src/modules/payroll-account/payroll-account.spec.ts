import { cents } from '../accounting/accounting.rules';
import { payrollLines, salaryPaymentLines, type PayrollMapping, type PayrollTotals } from './payroll-account.rules';

const net = (lines: { account_id: string; debit: number; credit: number }[], id: string) =>
  lines.filter((l) => l.account_id === id).reduce((s, l) => s + cents(l.debit) - cents(l.credit), 0) / 100;

describe('Payroll accounting rules', () => {
  const mappings: PayrollMapping[] = [
    { component_key: 'salary_expense', debit_account_id: 'acc-salary', credit_account_id: null },
    { component_key: 'income_tax', debit_account_id: null, credit_account_id: 'acc-tax' },
    { component_key: 'pension_employee', debit_account_id: null, credit_account_id: 'acc-pension' },
    { component_key: 'pension_employer', debit_account_id: 'acc-pension-exp', credit_account_id: 'acc-pension' },
    { component_key: 'net_salary', debit_account_id: null, credit_account_id: 'acc-payable' },
  ];

  it('builds balanced lines from payroll totals and mappings', () => {
    const totals: PayrollTotals = {
      salary_expense: 100_000,
      income_tax: 15_000,
      pension_employee: 7_000,
      pension_employer: 11_000,
      net_salary: 78_000,
    };
    const lines = payrollLines(totals, mappings);
    expect(lines.length).toBeGreaterThan(0);

    expect(net(lines, 'acc-salary')).toBe(100_000);
    expect(net(lines, 'acc-pension-exp')).toBe(11_000);
    expect(net(lines, 'acc-tax')).toBe(-15_000);
    expect(net(lines, 'acc-pension')).toBe(-7_000 - 11_000);
    expect(net(lines, 'acc-payable')).toBe(-78_000);

    const totalDebit = lines.reduce((s, l) => s + cents(l.debit), 0);
    const totalCredit = lines.reduce((s, l) => s + cents(l.credit), 0);
    expect(totalDebit).toBe(totalCredit);
  });

  it('skips components without a mapping', () => {
    const totals: PayrollTotals = {
      salary_expense: 50_000,
      unmapped_bonus: 5_000,
      net_salary: 50_000,
    };
    const lines = payrollLines(totals, mappings);
    expect(lines.every((l) => l.label !== 'unmapped bonus')).toBe(true);
  });

  it('skips zero-amount components', () => {
    const totals: PayrollTotals = {
      salary_expense: 0,
      income_tax: 0,
      pension_employee: 0,
      pension_employer: 0,
      net_salary: 0,
    };
    const lines = payrollLines(totals, mappings);
    expect(lines).toEqual([]);
  });

  it('handles fractional amounts', () => {
    const totals: PayrollTotals = {
      salary_expense: 1234.56,
      net_salary: 1234.56,
    };
    const lines = payrollLines(totals, mappings);
    expect(net(lines, 'acc-salary')).toBe(1234.56);
    expect(net(lines, 'acc-payable')).toBe(-1234.56);
  });
});

describe('PayrollAccountService', () => {
  it('aggregates totals and posts a balanced entry through the ledger', async () => {
    const { PayrollAccountService } = jest.requireActual('./payroll-account.service') as typeof import('./payroll-account.service');
    const year = new Date().getFullYear();
    const recorded: any[] = [];
    const ledger = {
      settings: jest.fn().mockResolvedValue({ id: 's1', start_date: `${year}-01-01`, auto_post: true, company_id: null } as any),
      record: jest.fn(async (_m: any, input: any) => { recorded.push(input); return 'e1'; }),
      reverse: jest.fn(),
      defaults: jest.fn(),
    };
    const runs = [
      { id: 'r1', name: `Payroll 1/${year}`, date: `${year}-01-31`, version: 'v1|100000|78000', company_id: null, branch_id: null },
    ];
    const mappingRows = [
      { component_key: 'salary_expense', debit_account_id: 'a-sal', credit_account_id: null },
      { component_key: 'income_tax', debit_account_id: null, credit_account_id: 'a-tax' },
      { component_key: 'pension_employee', debit_account_id: null, credit_account_id: 'a-pen' },
      { component_key: 'pension_employer', debit_account_id: 'a-pen-exp', credit_account_id: 'a-pen' },
      { component_key: 'net_salary', debit_account_id: null, credit_account_id: 'a-pay' },
    ];
    const aggregated = [
      { salary_expense: 100000, income_tax: 15000, pension_employee: 7000, pension_employer: 11000, loan_deduction: 0, other_deductions: 0, net_salary: 78000 },
    ];

    const routes: [RegExp, (params: string[]) => Row[] | Row][] = [
      [/FROM account_settings/, () => [{ start_date: `${year}-01-01` }]],
      [/FROM l LEFT JOIN d.*WHERE d\.id IS NULL/, () => []],
      [/FROM d[\s\S]*WHERE d\.version IS NOT NULL/, () => runs],
      [/FROM account_payroll_bridge_mappings/, () => mappingRows],
      [/FROM payroll_items/, () => aggregated],
    ];
    type Row = Record<string, any>;
    const conn = {
      query: jest.fn(async (sql: string, params?: any[]) => {
        for (const [re, fn] of routes) if (re.test(sql)) return fn(params ?? []);
        return [];
      }),
      transaction: jest.fn(async (fn: any) => fn(conn)),
    } as any;

    const svc = new PayrollAccountService({} as any, ledger as any);
    const r = await svc.sync(conn, { auto: false });

    expect(r.posted).toBe(1);
    expect(r.problems).toEqual([]);
    expect(recorded).toHaveLength(1);
    expect(recorded[0].journalCode).toBe('PAY');
    expect(recorded[0].source.model).toBe('payroll_run');
    const totalDebit = recorded[0].lines.reduce((s: number, l: any) => s + cents(l.debit), 0);
    const totalCredit = recorded[0].lines.reduce((s: number, l: any) => s + cents(l.credit), 0);
    expect(totalDebit).toBe(totalCredit);
  });

  it('reports a problem when there are neither mappings nor payroll default accounts', async () => {
    const { PayrollAccountService } = jest.requireActual('./payroll-account.service') as typeof import('./payroll-account.service');
    const year = new Date().getFullYear();
    const ledger = {
      settings: jest.fn().mockResolvedValue({ id: 's1', start_date: `${year}-01-01`, auto_post: true, company_id: null } as any),
      record: jest.fn(),
      reverse: jest.fn(),
      defaults: jest.fn(),
    };
    const runs = [
      { id: 'r1', name: `Payroll 1/${year}`, date: `${year}-01-31`, version: 'v1|50000|40000', company_id: null, branch_id: null },
    ];

    type Row = Record<string, any>;
    const routes: [RegExp, (params: string[]) => Row[] | Row][] = [
      [/FROM account_settings/, () => [{ start_date: `${year}-01-01` }]],
      [/FROM l LEFT JOIN d.*WHERE d\.id IS NULL/, () => []],
      [/FROM d[\s\S]*WHERE d\.version IS NOT NULL/, () => runs],
      [/FROM account_payroll_bridge_mappings/, () => []],
    ];
    const conn = {
      query: jest.fn(async (sql: string, params?: any[]) => {
        for (const [re, fn] of routes) if (re.test(sql)) return fn(params ?? []);
        return [];
      }),
      transaction: jest.fn(async (fn: any) => fn(conn)),
    } as any;

    const svc = new PayrollAccountService({} as any, ledger as any);
    const r = await svc.sync(conn, { auto: false });

    expect(r.posted).toBe(0);
    expect(r.problems).toHaveLength(1);
    expect(r.problems[0].problem).toMatch(/No payroll accounts/);
    expect(ledger.record).not.toHaveBeenCalled();
  });

  it('uses the payroll default accounts when no mappings are set, and the entry balances', async () => {
    const { defaultPayrollMappings, payrollLines } = jest.requireActual('./payroll-account.rules') as typeof import('./payroll-account.rules');
    const d = { salary_expense: '6200', salary_payable: '2300', employee_tax_payable: '2320', pension_payable: '2310', pension_employer_expense: '6210', suspense: '1990' };
    // gross 10000 = net 7550 + tax 1500 + pension 700 + loan 200 + late/other 50; employer pension 1100
    const lines = payrollLines({ salary_expense: 10000, net_salary: 7550, income_tax: 1500, pension_employee: 700, pension_employer: 1100, loan_deduction: 200, other_deductions: 50 }, defaultPayrollMappings(d));
    const dr = lines.reduce((t, l) => t + l.debit, 0);
    const cr = lines.reduce((t, l) => t + l.credit, 0);
    expect(dr).toBe(11100);
    expect(cr).toBe(11100);
    expect(lines.filter((l) => l.account_id === '2310').reduce((t, l) => t + l.credit, 0)).toBe(1800);
  });
});

describe('Salary payment rules', () => {
  it('creates balanced Dr Salaries payable / Cr Bank lines', () => {
    const lines = salaryPaymentLines(78000, { salary_payable: '2300', bank: '1020' });
    expect(lines).toHaveLength(2);
    const dr = lines.reduce((t, l) => t + cents(l.debit), 0);
    const cr = lines.reduce((t, l) => t + cents(l.credit), 0);
    expect(dr).toBe(cr);
    expect(lines[0].account_id).toBe('2300');
    expect(lines[0].debit).toBe(78000);
    expect(lines[1].account_id).toBe('1020');
    expect(lines[1].credit).toBe(78000);
  });

  it('returns empty for zero net salary', () => {
    expect(salaryPaymentLines(0, { salary_payable: '2300', bank: '1020' })).toEqual([]);
  });
});
