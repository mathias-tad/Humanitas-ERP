/**
 * Payroll <-> Accounting bridge rules: turn aggregated payroll-run totals and the accountant's
 * component→account mappings into balanced journal entry lines.
 *
 * Each mapping row says: for component_key X, debit account A and credit account B.
 * A mapping with only a debit or only a credit is valid (the other side comes from another
 * mapping — e.g. salary_expense is the debit side, net_salary is the credit side).
 *
 * Salary bank payment (round 5): when the bank transfer is confirmed,
 *   Dr Salaries payable (net amount)   Cr Bank
 */
import { cents, fromCents, type EntryLine } from '../accounting/accounting.rules';

export interface PayrollTotals { [componentKey: string]: number }

export interface PayrollMapping {
  component_key: string;
  debit_account_id: string | null;
  credit_account_id: string | null;
}

export const STANDARD_COMPONENTS = [
  'salary_expense',
  'income_tax',
  'pension_employee',
  'pension_employer',
  'loan_deduction',
  'other_deductions',
  'net_salary',
] as const;

export function payrollLines(totals: PayrollTotals, mappings: PayrollMapping[]): EntryLine[] {
  const lines: EntryLine[] = [];
  for (const m of mappings) {
    const amount = totals[m.component_key];
    if (amount === undefined || amount === null) continue;
    const c = cents(amount);
    if (c === 0) continue;
    const label = m.component_key.replace(/_/g, ' ');
    if (m.debit_account_id) {
      lines.push({ account_id: m.debit_account_id, debit: Number(fromCents(c)), credit: 0, label });
    }
    if (m.credit_account_id) {
      lines.push({ account_id: m.credit_account_id, debit: 0, credit: Number(fromCents(c)), label });
    }
  }
  return lines;
}

/**
 * The mappings used when the accountant has set none, from the chart's default accounts:
 *   Dr Salaries and wages (gross)        Cr Salaries payable (net)
 *   Cr Employee income tax payable       Cr Pension payable (employee share)
 *   Dr Employer pension expense          Cr Pension payable (employer share)
 *   Loan and other deductions are credited to suspense until mapped (they belong to the loans).
 */
export function defaultPayrollMappings(d: Record<string, string>): PayrollMapping[] {
  return [
    { component_key: 'salary_expense', debit_account_id: d.salary_expense, credit_account_id: null },
    { component_key: 'net_salary', debit_account_id: null, credit_account_id: d.salary_payable },
    { component_key: 'income_tax', debit_account_id: null, credit_account_id: d.employee_tax_payable },
    { component_key: 'pension_employee', debit_account_id: null, credit_account_id: d.pension_payable },
    { component_key: 'pension_employer', debit_account_id: d.pension_employer_expense, credit_account_id: d.pension_payable },
    { component_key: 'loan_deduction', debit_account_id: null, credit_account_id: d.suspense },
    { component_key: 'other_deductions', debit_account_id: null, credit_account_id: d.suspense },
  ];
}

export interface SalaryPaymentAccounts {
  salary_payable: string;
  bank: string;
}

export function salaryPaymentLines(netSalary: number, accounts: SalaryPaymentAccounts): EntryLine[] {
  const c = cents(netSalary);
  if (c === 0) return [];
  return [
    { account_id: accounts.salary_payable, debit: Number(fromCents(c)), credit: 0, label: 'Salary bank payment' },
    { account_id: accounts.bank, debit: 0, credit: Number(fromCents(c)), label: 'Salary bank payment' },
  ];
}
