-- ==============================================================================
-- AI knowledge (rule 20): accounting round 5 — salary bank payments, POS daily
-- Z-report summaries, landed-cost variances, and per-vehicle analytic accounts.
-- Web and mobile. Idempotent (ON CONFLICT DO NOTHING).
-- ==============================================================================
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
-- ── Salary Bank Payments ──────────────────────────────────────────────────
(
  'accounting', 'Salary Bank Payments', '/accounting/settings', 'AccountingScreen', 'Home -> Accounting -> Settings -> Payroll Bridge', 'both',
  'Confirm that the bank transfer for a payroll run''s net salary has been paid. When confirmed, the payroll-account bridge posts a journal entry in the BNK journal: Dr Salaries Payable (the net amount), Cr Bank (the bank account used for the transfer). If the payment is reverted, the entry is reversed on the next sync run. This completes the payroll payment cycle: the payroll run books the accrual (Dr Salary Expense, Cr Salaries Payable), and the salary payment clears the payable.',
  $kb$["confirm_salary_payment", "revert_salary_payment"]$kb$::jsonb,
  $kb$[{"label": "Confirm Salary Payment", "location": "Accounting -> Settings -> Payroll Bridge tab, Salary Payments section"}, {"label": "Revert Payment", "location": "Per-run action after payment is confirmed"}]$kb$::jsonb,
  $kb$["view_accounting", "manage_payroll_bridge"]$kb$::jsonb,
  $kb${"web": ["Go to Accounting -> Settings -> Payroll Bridge tab.", "In the Salary Payments section, find the completed payroll run.", "Click Confirm Salary Payment.", "Enter the payment date and optionally select the bank account used.", "Click Confirm. The bridge posts Dr Salaries Payable / Cr Bank on the next sync.", "To undo, click Revert Payment on the confirmed run."], "mobile": ["Open Home -> Accounting -> Settings -> Payroll Bridge.", "Salary payment confirmation is done on the web."]}$kb$::jsonb
),
-- ── POS Daily Z-Report Summaries ──────────────────────────────────────────
(
  'accounting', 'POS Daily Z-Report Summaries', '/accounting/settings', 'AccountingScreen', 'Home -> Accounting -> Settings', 'both',
  'When the POS daily summary setting is on (default off), the POS-account bridge aggregates all non-invoiced POS orders and refunds for each day + company + branch into one journal entry instead of one per order. This reduces the number of journal entries from hundreds per day to one per location per day. The entry is a Z-report style summary: Dr Cash/Bank/Mobile Money (total payments by method, with cash netted for change given), Cr Revenue (net of tax), Cr VAT/TOT/Excise (tax totals). Refund totals are on the opposite side. Switching modes never reverses entries already posted: only orders not yet posted go into a daily summary, and a day that already has per-order entries stays per-order.',
  $kb$["toggle_pos_daily_summary", "view_daily_summaries"]$kb$::jsonb,
  $kb$[{"label": "POS Daily Summary toggle", "location": "Accounting -> Settings -> POS section"}]$kb$::jsonb,
  $kb$["view_accounting", "manage_accounting_settings"]$kb$::jsonb,
  $kb${"web": ["Go to Accounting -> Settings.", "Find the POS section.", "Toggle POS Daily Z-Report Summary on or off (default is off).", "When on, the bridge creates one aggregated entry per day per location for orders not yet posted.", "When off, each POS order gets its own journal entry.", "Switching modes never reverses entries already posted; only new orders follow the new mode."], "mobile": ["Open Home -> Accounting -> Settings.", "The POS daily summary setting is visible in the settings.", "Toggle changes are done on the web."]}$kb$::jsonb
),
-- ── Landed-Cost Variances ─────────────────────────────────────────────────
(
  'accounting', 'Landed-Cost Variances', '/accounting/settings', 'AccountingScreen', 'Home -> Accounting -> Settings -> Stock Valuation', 'both',
  'Landed costs (freight, insurance, customs duties) added to inventory receipts after the goods arrive are posted to the ledger by the stock-account bridge when the landed-cost record is posted in Purchasing. Each posted landed cost creates: Dr Inventory (stock_valuation), Cr the vendor bill line''s expense/clearing account (or Goods Received Not Yet Billed as fallback). The data comes from Purchasing''s inventory_landed_costs, inventory_landed_cost_lines, and inventory_landed_cost_adjustments tables. Landed costs are distributed to receipt lines by value, quantity, weight, or equally.',
  $kb$["view_landed_cost_entries", "create_landed_cost_distribution"]$kb$::jsonb,
  $kb$[{"label": "Landed Cost Distribution", "location": "Inventory -> Receipt detail -> Landed Costs section"}]$kb$::jsonb,
  $kb$["view_accounting", "manage_accounting_settings"]$kb$::jsonb,
  $kb${"web": ["Landed-cost variances are posted automatically by the stock-account bridge.", "View them in Accounting -> Journal Entries filtered by STJ journal and source model stock_landed_cost.", "Landed cost distributions are created from the Inventory receipt detail page."], "mobile": ["Landed-cost variance entries are visible in the Journal Entries list.", "Distribution management is done on the web."]}$kb$::jsonb
),
-- ── Per-Vehicle Analytic Accounts ─────────────────────────────────────────
(
  'accounting', 'Per-Vehicle Analytic Accounts', '/accounting/settings', 'AccountingScreen', 'Home -> Accounting -> Settings -> Fleet Bridge', 'both',
  'Each fleet vehicle can be linked to an analytic account for detailed cost tracking. When the fleet-account bridge posts a cost entry, the debit line carries the vehicle''s analytic_account_id, so fleet expenses flow into the analytic accounting reports grouped by vehicle. Set the analytic account on the vehicle''s detail page in Fleet Management.',
  $kb$["set_vehicle_analytic_account", "view_analytic_costs_by_vehicle"]$kb$::jsonb,
  $kb$[{"label": "Analytic Account", "location": "Fleet -> Vehicle detail -> Analytic Account field"}]$kb$::jsonb,
  $kb$["view_accounting", "manage_fleet_bridge"]$kb$::jsonb,
  $kb${"web": ["Go to Fleet -> Vehicles -> open a vehicle.", "Set the Analytic Account field to link costs to an analytic plan.", "Fleet cost entries posted by the bridge will carry this analytic account on the expense line.", "View costs per vehicle in Accounting -> Reports -> Analytic Accounting."], "mobile": ["Open Home -> Fleet -> Vehicles -> vehicle detail.", "The analytic account can be viewed; editing is done on the web."]}$kb$::jsonb
)
ON CONFLICT DO NOTHING;
