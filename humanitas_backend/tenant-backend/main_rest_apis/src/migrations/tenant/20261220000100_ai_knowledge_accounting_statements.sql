-- ==============================================================================
-- AI knowledge (rule 20): Profit and loss and Balance sheet (IAS 1) in Accounting
-- Reports, web and mobile. Idempotent.
-- ==============================================================================
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES (
  'accounting', 'Financial Statements', '/accounting/reports?tab=pl', 'AccountingScreen', 'Home -> Accounting -> Reports -> P&L / Balance', 'both',
  'Statement of profit or loss for a period (revenue, cost of sales, gross profit, other income, operating expenses, depreciation, profit for the period) and statement of financial position on a date (current and non-current assets, current and non-current liabilities, equity with retained earnings of earlier years and profit for the current year). Built from posted journal entries only; assets always equal liabilities plus equity, and a warning shows if they do not. Optional comparison: previous period or the same period last year for profit and loss, one year earlier for the balance sheet.',
  $kb$["view_profit_and_loss", "export_profit_and_loss_csv", "view_balance_sheet", "export_balance_sheet_csv", "compare_periods"]$kb$::jsonb,
  $kb$[{"label": "Profit and loss / Balance sheet", "location": "Accounting -> Reports tabs"}, {"label": "Compare with previous period / same period last year", "location": "Accounting -> Reports -> Profit and loss"}, {"label": "Compare with one year earlier", "location": "Accounting -> Reports -> Balance sheet"}, {"label": "Export CSV", "location": "Accounting -> Reports -> Profit and loss / Balance sheet"}]$kb$::jsonb,
  $kb$["view_accounting", "view_accounting_reports", "export_accounting_reports"]$kb$::jsonb,
  $kb${"web": ["Open Accounting -> Reports and choose Profit and loss.", "Pick This month, This quarter, This year or custom From and To dates.", "Optionally choose Compare with previous period or Compare with same period last year.", "Click an account line to open its General ledger for the same dates; click Export CSV to download.", "Choose Balance sheet, set the As of date, optionally switch on Compare with one year earlier, and click any account for its General ledger."], "mobile": ["Open Home -> Accounting -> Reports tab.", "Tap P&L and pick From and To dates, or tap Balance and pick the As of date.", "Totals such as Gross profit, Total assets and Total liabilities and equity show under their sections."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
