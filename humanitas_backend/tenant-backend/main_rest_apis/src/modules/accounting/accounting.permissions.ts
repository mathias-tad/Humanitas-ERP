/**
 * Accounting permissions — one permission per action (AGENTS.md rule 27). Registered in
 * roles.service.ts (role defaults) and permission-catalog.ts (Access Control page).
 */
export const ACCOUNTING_PERMISSIONS = {
  /** See the chart of accounts, journals and journal entries. */
  view: 'view_accounting',
  manage_accounts: 'manage_chart_of_accounts',
  manage_journals: 'manage_accounting_journals',
  create_entries: 'create_journal_entries',
  post_entries: 'post_journal_entries',
  reverse_entries: 'reverse_journal_entries',
  /** Delete a draft entry that was never posted. */
  delete_entries: 'delete_journal_entries',
  view_reports: 'view_accounting_reports',
  export_reports: 'export_accounting_reports',
  /** Start date, lock date, fiscal year, default accounts, chart setup. */
  settings: 'manage_accounting_settings',
  /** Post documents from Invoicing (and later other modules) now. */
  sync: 'run_accounting_sync',
  /** Bank and cash statements: import, match with the books, post fees, confirm. */
  reconcile_bank: 'reconcile_bank_statements',
  /** Fixed assets: categories, the register, confirming, setting back to draft. */
  manage_assets: 'manage_fixed_assets',
  /** Post monthly depreciation to the ledger. */
  post_depreciation: 'post_asset_depreciation',
  /** Sell or scrap an asset (posts the disposal), and undo it. */
  dispose_assets: 'dispose_fixed_assets',
  /** VAT and withholding declarations: prepare, save drafts with adjustments, delete drafts. */
  manage_tax: 'manage_tax_declarations',
  /** File a declaration (freeze it, post the VAT settlement) and set a filed one back to draft. */
  file_tax: 'file_tax_declarations',
  /** Payment follow-up of overdue customers: send reminders, log letters and calls, set the levels. */
  manage_followups: 'manage_payment_followups',
  /** Internal transfers between bank, cash and mobile money accounts, and petty cash expenses. */
  manage_cash: 'manage_cash_transfers',
  /** Cancel a transfer or petty cash expense (reverses its entry). */
  cancel_cash: 'cancel_cash_transfers',
  /** Create, edit, delete and toggle recurring journal entries. */
  manage_recurring: 'manage_recurring_entries',
  /** Create, close and reopen fiscal periods. */
  manage_fiscal_periods: 'manage_fiscal_periods',
  /** View the accounting audit log (lock date changes, period closes). */
  view_audit_log: 'view_accounting_audit_log',
  /** Manage payment terms (create, edit, deactivate). */
  manage_payment_terms: 'manage_payment_terms',
  /** Run FX unrealised gain/loss revaluation. */
  run_fx_revaluation: 'run_fx_revaluation',
  /** Create, edit and deactivate analytic plans and their accounts. */
  manage_analytics: 'manage_analytic_accounting',
  /** Create, confirm, and manage budgets and budget lines. */
  manage_budgets: 'manage_accounting_budgets',
  /** View budget vs actuals comparison report. */
  view_budget_report: 'view_budget_vs_actual_report',
  /** Configure payroll journal bridge mappings. */
  manage_payroll_bridge: 'manage_payroll_bridge',
  /** Create, edit and delete bank reconciliation rules. */
  manage_reconciliation_rules: 'manage_reconciliation_rules',
  /** IFRS reporting: statement lines, account mappings, framework choice, notes. */
  manage_ifrs: 'manage_ifrs_reporting',
  /** View OCR scan results. */
  view_ocr: 'view_ocr_scans',
  /** Upload and create OCR scans. */
  create_ocr: 'create_ocr_scans',
  /** Edit OCR results and confirm scans. */
  edit_ocr: 'edit_ocr_scans',
  /** Delete pending/failed OCR scans. */
  delete_ocr: 'delete_ocr_scans',
  /** Configure fleet journal bridge mappings (cost_type → accounts). */
  manage_fleet_bridge: 'manage_fleet_bridge',
  /** Upload, view and remove attachments on journal entries. */
  manage_entry_attachments: 'manage_entry_attachments',
} as const;

const values = <T extends Record<string, string>>(o: T) => Object.values(o) as T[keyof T][];
const P = ACCOUNTING_PERMISSIONS;

export const ALL_ACCOUNTING_PERMISSIONS: string[] = values(P);
/** Locking periods, changing the setup and deleting drafts stay with administrators. */
export const ACCOUNTING_ADMIN_ONLY_PERMISSIONS: string[] = [P.settings, P.delete_entries, P.manage_accounts, P.cancel_cash, P.manage_fiscal_periods, P.view_audit_log, P.run_fx_revaluation, P.manage_payroll_bridge, P.manage_fleet_bridge, P.manage_ifrs];
export const ACCOUNTING_MANAGER_PERMISSIONS: string[] = ALL_ACCOUNTING_PERMISSIONS.filter((p) => !ACCOUNTING_ADMIN_ONLY_PERMISSIONS.includes(p));
/** Employees get nothing in Accounting by default. */
export const ACCOUNTING_EMPLOYEE_PERMISSIONS: string[] = [];
