-- ==============================================================================
-- AI knowledge for Accounting (rule 20): setup/settings, chart of accounts,
-- journals, manual journal entries, trial balance, general ledger, partner balances.
-- Web and mobile. Idempotent.
-- ==============================================================================
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'accounting', 'Accounting Settings & Sync', '/accounting/settings', 'AccountingScreen', 'Home -> Accounting -> Settings', 'both',
  'Install the Ethiopian chart of accounts (42 IFRS accounts), journals, and default accounts, configure start date, lock date, fiscal year end (default July 7), auto-posting from Invoicing, and post waiting Invoicing documents on demand.',
  $kb$["setup_accounting", "update_accounting_settings", "update_default_accounts", "run_accounting_sync"]$kb$::jsonb,
  $kb$[{"label": "Set up Accounting", "location": "Accounting -> Settings (when not configured)"}, {"label": "Save settings", "location": "Accounting -> Settings"}, {"label": "Unlock", "location": "Accounting -> Settings -> Lock date"}, {"label": "Post now", "location": "Accounting -> Settings -> Invoicing documents card"}, {"label": "Save defaults", "location": "Accounting -> Settings -> Default accounts"}]$kb$::jsonb,
  $kb$["view_accounting", "manage_accounting_settings", "run_accounting_sync"]$kb$::jsonb,
  $kb${"web": ["Open Accounting -> Accounting Settings.", "If not configured yet, choose a Start date and click Set up Accounting.", "Adjust Start date, Lock date (for closed periods), Fiscal year end, and Auto-post Invoicing documents, then click Save settings.", "Review Default accounts and click Save defaults after changes.", "Use the Invoicing documents card to view waiting counts and click Post now to post pending invoices, bills, credit notes, and payments."], "mobile": ["Open Home -> Accounting -> Settings tab.", "View start date, lock date, and auto-post status.", "Tap Post now to sync waiting Invoicing documents into the ledger."]}$kb$::jsonb
),
(
  'accounting', 'Chart of Accounts', '/accounting/accounts', 'AccountingScreen', 'Home -> Accounting -> Accounts', 'both',
  'View accounts grouped by statement type with normal-side balances in ETB, filter by search, type, or archived status, create or edit accounts, archive/restore unused accounts, and click an account to open its General Ledger.',
  $kb$["list_accounts", "create_account", "edit_account", "archive_account", "restore_account"]$kb$::jsonb,
  $kb$[{"label": "New account", "location": "Accounting -> Chart of Accounts, top bar"}, {"label": "Edit / Archive / Restore", "location": "Account row actions"}]$kb$::jsonb,
  $kb$["view_accounting", "manage_chart_of_accounts"]$kb$::jsonb,
  $kb${"web": ["Open Accounting -> Chart of Accounts.", "Search by code or name, filter by account type, or toggle Show archived.", "Click New account to add a custom account, or Edit/Archive on a row.", "Click any account row to open its General Ledger."], "mobile": ["Open Home -> Accounting -> Accounts tab.", "Search by account code or name to check its balance in ETB."]}$kb$::jsonb
),
(
  'accounting', 'Journal Entries', '/accounting/entries', 'AccountingScreen', 'Home -> Accounting -> Entries', 'both',
  'Browse manual and automated journal entries with filters (state, journal, partner, date range, search), create or edit draft entries with live debit/credit balance checking, post balanced drafts, delete never-posted drafts, or reverse posted entries.',
  $kb$["list_entries", "create_entry", "edit_entry", "post_entry", "reverse_entry", "delete_entry"]$kb$::jsonb,
  $kb$[{"label": "New entry", "location": "Accounting -> Journal Entries, top bar"}, {"label": "Save / Post / Delete", "location": "Journal Entry form toolbar"}, {"label": "Reverse", "location": "Posted Journal Entry toolbar"}]$kb$::jsonb,
  $kb$["view_accounting", "create_journal_entries", "post_journal_entries", "reverse_journal_entries", "delete_journal_entries"]$kb$::jsonb,
  $kb${"web": ["Open Accounting -> Journal Entries and click New entry.", "Select a journal, entry date, optional reference and partner.", "Add lines picking accounts by code/name and entering debit or credit; the footer shows the live difference.", "Click Save, then Post once debits equal credits.", "To correct a posted entry, open it and click Reverse with a reversal date and reason."], "mobile": ["Open Home -> Accounting -> Entries tab.", "Filter by All/Draft/Posted or search by number/reference.", "Tap an entry to view its lines and tap Post or Reverse."]}$kb$::jsonb
),
(
  'accounting', 'Journals', '/accounting/journals', 'AccountingScreen', 'Home -> Accounting -> Entries', 'web',
  'List sales, purchase, cash, bank, and miscellaneous journals and edit their name, default account, or active status.',
  $kb$["list_journals", "create_journal", "edit_journal"]$kb$::jsonb,
  $kb$[{"label": "New journal", "location": "Accounting -> Journals, top bar"}, {"label": "Edit", "location": "Journal row action"}]$kb$::jsonb,
  $kb$["view_accounting", "manage_accounting_journals"]$kb$::jsonb,
  $kb${"web": ["Open Accounting -> Journals.", "Click New journal to create one or click Edit on an existing journal to change its name, default account, or active status."], "mobile": ["Journal codes and names are shown on each entry in Home -> Accounting -> Entries."]}$kb$::jsonb
),
(
  'accounting', 'Accounting Reports', '/accounting/reports', 'AccountingScreen', 'Home -> Accounting -> Reports', 'both',
  'View Trial Balance (with date range, hide-zero toggle, balance check, and CSV export), General Ledger per account (running balance, pagination, and CSV export), and Customer/Vendor balances as of a date with drilldown to General Ledger.',
  $kb$["view_trial_balance", "export_trial_balance_csv", "view_general_ledger", "export_general_ledger_csv", "view_partner_balances"]$kb$::jsonb,
  $kb$[{"label": "Export CSV", "location": "Accounting -> Reports -> Trial balance / General ledger"}, {"label": "Trial balance / General ledger / Customer / Vendor balances", "location": "Accounting -> Reports tabs"}]$kb$::jsonb,
  $kb$["view_accounting_reports", "export_accounting_reports"]$kb$::jsonb,
  $kb${"web": ["Open Accounting -> Reports.", "In Trial balance, pick a date range preset or custom dates, toggle Hide zero-balance accounts, and click Export CSV or click any row for its General Ledger.", "In General ledger, pick an account to inspect running balances and export CSV.", "In Customer / Vendor balances, choose receivables or payables and an As-of date, then click a partner row to drill into its General Ledger."], "mobile": ["Open Home -> Accounting -> Reports tab.", "Switch between Trial balance and Partner balances and pick dates."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
