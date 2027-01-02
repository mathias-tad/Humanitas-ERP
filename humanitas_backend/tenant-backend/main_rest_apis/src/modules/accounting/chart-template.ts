/**
 * Ready chart of accounts for an Ethiopian company (VAT, turnover tax, excise, withholding,
 * pension), with the default accounts the posting rules use and the standard journals.
 * Account types follow IFRS statement groups, so the statements can be built from them.
 * A company can rename, add and archive accounts after setup; the template is only a start,
 * to be reviewed by the company's accountant.
 */
import type { AccountType, JournalType } from './accounting.rules';

export interface TemplateAccount {
  code: string;
  name: string;
  type: AccountType;
  reconcile?: boolean;
}

export const ET_CHART: TemplateAccount[] = [
  // Assets
  { code: '1010', name: 'Cash on hand', type: 'asset_cash' },
  { code: '1020', name: 'Bank', type: 'asset_cash' },
  { code: '1030', name: 'Mobile money (Telebirr, M-Pesa)', type: 'asset_cash' },
  { code: '1100', name: 'Accounts receivable', type: 'asset_receivable', reconcile: true },
  { code: '1150', name: 'VAT withheld by customers', type: 'asset_current' },
  { code: '1160', name: 'Income tax withheld by customers', type: 'asset_current' },
  { code: '1200', name: 'Inventory', type: 'asset_current' },
  { code: '1210', name: 'Work-in-process', type: 'asset_current' },
  { code: '1220', name: 'Goods in transit', type: 'asset_current' },
  { code: '1300', name: 'VAT receivable (input VAT)', type: 'asset_current' },
  { code: '1400', name: 'Prepayments and advances to suppliers', type: 'asset_prepayments' },
  { code: '1500', name: 'Property, plant and equipment', type: 'asset_fixed' },
  { code: '1590', name: 'Accumulated depreciation', type: 'asset_fixed' },
  { code: '1600', name: 'Intangible assets', type: 'asset_non_current' },
  { code: '1690', name: 'Accumulated amortisation', type: 'asset_non_current' },
  { code: '1990', name: 'Suspense', type: 'asset_current' },
  // Liabilities
  { code: '2100', name: 'Accounts payable', type: 'liability_payable', reconcile: true },
  { code: '2150', name: 'Goods received not yet billed', type: 'liability_current', reconcile: true },
  { code: '2200', name: 'VAT payable (output VAT)', type: 'liability_current' },
  { code: '2210', name: 'Turnover tax payable', type: 'liability_current' },
  { code: '2220', name: 'Excise tax payable', type: 'liability_current' },
  { code: '2230', name: 'Withholding tax payable', type: 'liability_current' },
  { code: '2240', name: 'Income tax payable', type: 'liability_current' },
  { code: '2300', name: 'Salaries payable', type: 'liability_current' },
  { code: '2310', name: 'Pension contributions payable', type: 'liability_current' },
  { code: '2320', name: 'Employee income tax payable', type: 'liability_current' },
  { code: '2400', name: 'Customer advances and store credit', type: 'liability_current' },
  { code: '2500', name: 'Long-term loans', type: 'liability_non_current' },
  // Equity
  { code: '3100', name: 'Share capital', type: 'equity' },
  { code: '3200', name: 'Retained earnings', type: 'equity' },
  { code: '3300', name: 'Revaluation surplus', type: 'equity' },
  { code: '3900', name: 'Current year earnings', type: 'equity_unaffected' },
  // Income
  { code: '4100', name: 'Sales', type: 'income' },
  { code: '4200', name: 'Services', type: 'income' },
  { code: '4300', name: 'Rental income', type: 'income' },
  { code: '4900', name: 'Other income', type: 'income_other' },
  { code: '4800', name: 'Foreign exchange gain', type: 'income_other' },
  { code: '4910', name: 'Gain on disposal of fixed assets', type: 'income_other' },
  // Cost of revenue and expenses
  { code: '5100', name: 'Cost of goods sold', type: 'expense_direct_cost' },
  { code: '5150', name: 'Inventory adjustments and scrap', type: 'expense_direct_cost' },
  { code: '5170', name: 'Production cost absorbed', type: 'expense_direct_cost' },
  { code: '5180', name: 'Production variance', type: 'expense_direct_cost' },
  { code: '5190', name: 'Excise tax on production', type: 'expense_direct_cost' },
  { code: '5160', name: 'Purchase price differences', type: 'expense_direct_cost' },
  { code: '6100', name: 'Purchases and general expenses', type: 'expense' },
  { code: '6200', name: 'Salaries and wages', type: 'expense' },
  { code: '6210', name: 'Pension contribution (employer)', type: 'expense' },
  { code: '6300', name: 'Rent', type: 'expense' },
  { code: '6400', name: 'Utilities and communication', type: 'expense' },
  { code: '6500', name: 'Vehicle and fuel expenses', type: 'expense' },
  { code: '6600', name: 'Depreciation', type: 'expense_depreciation' },
  { code: '6610', name: 'Amortisation', type: 'expense_depreciation' },
  { code: '6630', name: 'Impairment losses', type: 'expense' },
  { code: '6700', name: 'Bank charges', type: 'expense' },
  { code: '6800', name: 'Foreign exchange differences', type: 'expense' },
  { code: '6900', name: 'Other expenses', type: 'expense' },
  { code: '6910', name: 'Loss on disposal of fixed assets', type: 'expense' },
  { code: '4920', name: 'Unrealised FX gain', type: 'income' },
  { code: '6920', name: 'Unrealised FX loss', type: 'expense' },
  { code: '4810', name: 'Cash discount received', type: 'income_other' },
  { code: '6150', name: 'Cash discount granted', type: 'expense' },
];

/** The accounts the posting rules use, by key (account_defaults). */
export const DEFAULT_ACCOUNT_KEYS = {
  receivable: '1100',
  payable: '2100',
  income: '4100',
  expense: '6100',
  vat_output: '2200',
  vat_input: '1300',
  tot_payable: '2210',
  excise_payable: '2220',
  vat_withheld_receivable: '1150',
  income_tax_withheld_receivable: '1160',
  withholding_payable: '2230',
  customer_credit: '2400',
  cash: '1010',
  bank: '1020',
  mobile_money: '1030',
  suspense: '1990',
  retained_earnings: '3200',
  current_year_earnings: '3900',
  // Inventory valuation (stock_account bridge; used when perpetual valuation is on).
  stock_valuation: '1200',
  stock_input: '2150',
  cogs: '5100',
  stock_adjustment: '5150',
  price_difference: '5160',
  // Manufacturing (MRP): work-in-process and production cost absorption.
  wip: '1210',
  production_cost_absorbed: '5170',
  production_variance: '5180',
  // Fixed assets: what a disposal gains or loses against the book value.
  asset_gain: '4910',
  asset_loss: '6910',
  // FX revaluation: unrealised gain and loss on foreign-currency balances.
  fx_gain: '4920',
  fx_loss: '6920',
  // Realised exchange differences when a foreign invoice or bill is paid at another rate.
  fx_realised_gain: '4800',
  fx_realised_loss: '6800',
  // IAS 16 revaluation surplus (equity / OCI) and IAS 36 impairment losses.
  revaluation_surplus: '3300',
  impairment_loss: '6630',
  excise_expense: '5190',
  // Goods in transit: stock moving between warehouses via a transit location.
  goods_in_transit: '1220',
  // Fleet expenses: vehicle costs, fuel, maintenance.
  fleet_expense: '6500',
  // Payroll: salary expense, payables, pension, tax.
  salary_expense: '6200',
  salary_payable: '2300',
  pension_payable: '2310',
  employee_tax_payable: '2320',
  pension_employer_expense: '6210',
  cash_discount_granted: '6150',
  cash_discount_received: '4810',
} as const;
export type DefaultAccountKey = keyof typeof DEFAULT_ACCOUNT_KEYS;
/** Defaults a chart may lack (added after charts existed): posting falls back to another account. */
export const OPTIONAL_DEFAULT_KEYS: readonly DefaultAccountKey[] = [
  'fx_realised_gain', 'fx_realised_loss', 'revaluation_surplus', 'impairment_loss', 'excise_expense',
  'goods_in_transit', 'fleet_expense', 'salary_expense', 'salary_payable', 'pension_payable',
  'employee_tax_payable', 'pension_employer_expense',
  'cash_discount_granted', 'cash_discount_received',
];
/** Defaults posting needs; a chart without one of them gets a clear error. */
export const DEFAULT_ACCOUNT_KEY_LIST = (Object.keys(DEFAULT_ACCOUNT_KEYS) as DefaultAccountKey[]).filter((k) => !OPTIONAL_DEFAULT_KEYS.includes(k));

export interface TemplateJournal {
  code: string;
  name: string;
  type: JournalType;
  /** Template account code used as the journal's default account. */
  account?: string;
}

export const ET_JOURNALS: TemplateJournal[] = [
  { code: 'SAL', name: 'Customer invoices', type: 'sale', account: '4100' },
  { code: 'PUR', name: 'Vendor bills', type: 'purchase', account: '6100' },
  { code: 'CSH', name: 'Cash', type: 'cash', account: '1010' },
  { code: 'BNK', name: 'Bank', type: 'bank', account: '1020' },
  { code: 'MOB', name: 'Mobile money', type: 'bank', account: '1030' },
  { code: 'MISC', name: 'Miscellaneous operations', type: 'general' },
  { code: 'STJ', name: 'Inventory valuation', type: 'general', account: '1200' },
  { code: 'PAY', name: 'Payroll', type: 'general' },
  { code: 'POS', name: 'Point of Sale', type: 'general' },
  { code: 'FLT', name: 'Fleet expenses', type: 'general' },
];
