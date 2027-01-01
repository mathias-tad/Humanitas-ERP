-- ==============================================================================
-- AI knowledge (rule 20): accounting round 4 — payroll bridge postings, POS bridge
-- postings (without double revenue), fleet bridge postings, journal entry attachments,
-- goods in transit. Web and mobile. Idempotent (ON CONFLICT DO NOTHING).
-- ==============================================================================
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
-- ── Payroll Bridge Postings ─────────────────────────────────────────────────
(
  'accounting', 'Payroll Bridge Postings', '/accounting/settings', 'AccountingScreen', 'Home -> Accounting -> Settings -> Payroll Bridge', 'both',
  'Configure how completed payroll runs are posted to the general ledger. Map each payroll component (salary expense, income tax, pension employee, pension employer, loan deductions, net salary) to a debit and credit account. When a payroll run is completed, the bridge automatically posts a balanced journal entry in the PAY journal aggregating all employee items by component. The entry is reversed and re-posted if the run totals change.',
  $kb$["view_payroll_bridge_mappings", "create_payroll_mapping", "edit_payroll_mapping", "delete_payroll_mapping"]$kb$::jsonb,
  $kb$[{"label": "Add Mapping", "location": "Accounting -> Settings -> Payroll Bridge tab, top right"}, {"label": "Edit / Delete", "location": "Per row actions in the payroll mappings table"}]$kb$::jsonb,
  $kb$["view_accounting", "manage_payroll_bridge"]$kb$::jsonb,
  $kb${"web": ["Go to Accounting -> Settings -> Payroll Bridge tab.", "Click Add Mapping to map a payroll component (e.g. salary_expense) to a debit and credit account.", "Set the journal code (defaults to PAY).", "Once mappings are saved, the bridge posts completed payroll runs automatically every minute when auto-post is on, or on demand via Post Now.", "View posted payroll entries in Accounting -> Journal Entries filtered by the PAY journal."], "mobile": ["Open Home -> Accounting -> Settings -> Payroll Bridge.", "View the list of component-to-account mappings.", "Managing payroll bridge mappings is done on the web."]}$kb$::jsonb
),
-- ── POS Bridge Postings (without double revenue) ────────────────────────────
(
  'accounting', 'POS Bridge Postings', '/accounting/settings', 'AccountingScreen', 'Home -> Accounting -> Settings -> POS Bridge', 'both',
  'Automatically post POS orders to the general ledger using the POS journal. The bridge posts paid POS orders that have NOT been invoiced through the Invoicing module, preventing double revenue. For each order: Dr Cash/Bank/Mobile Money (by payment method), Cr Revenue, Cr VAT. Refunds are posted with reversed amounts. Orders that already have invoices posted by the invoicing-account bridge are skipped. The bridge runs every minute when auto-post is on.',
  $kb$["view_pos_bridge_status", "trigger_pos_sync"]$kb$::jsonb,
  $kb$[{"label": "Post Now", "location": "Accounting -> Settings -> Stock Valuation / Bridges section"}]$kb$::jsonb,
  $kb$["view_accounting", "manage_accounting_settings"]$kb$::jsonb,
  $kb${"web": ["Go to Accounting -> Settings.", "The POS bridge posts paid orders without invoices automatically when auto-post is on.", "View posted POS entries in Accounting -> Journal Entries filtered by the POS journal.", "Orders already invoiced through the Invoicing bridge are not double-counted."], "mobile": ["Open Home -> Accounting -> Settings.", "The POS bridge status is visible in the bridges section.", "Managing POS bridge settings is done on the web."]}$kb$::jsonb
),
-- ── Fleet Bridge Postings ───────────────────────────────────────────────────
(
  'accounting', 'Fleet Bridge Postings', '/accounting/settings', 'AccountingScreen', 'Home -> Accounting -> Settings -> Fleet Bridge', 'both',
  'Configure how fleet costs are posted to the general ledger. Map each fleet cost type (fuel, maintenance, insurance, fines, toll, parking, other) to a debit and credit account. Fleet costs from fleet_costs, fleet_fuel_logs, and fleet_service_logs are automatically posted using the FLT journal. The default mapping uses Vehicle Expense (6500) as debit and Accounts Payable (2100) as credit. The bridge runs every minute when auto-post is on.',
  $kb$["view_fleet_bridge_mappings", "create_fleet_mapping", "edit_fleet_mapping", "delete_fleet_mapping"]$kb$::jsonb,
  $kb$[{"label": "Add Mapping", "location": "Accounting -> Settings -> Fleet Bridge tab, top right"}, {"label": "Edit / Delete", "location": "Per row actions in the fleet mappings table"}]$kb$::jsonb,
  $kb$["view_accounting", "manage_fleet_bridge"]$kb$::jsonb,
  $kb${"web": ["Go to Accounting -> Settings -> Fleet Bridge tab.", "Click Add Mapping to map a fleet cost type to debit and credit accounts.", "Set the journal code (defaults to FLT).", "Once mappings are saved, the bridge posts fleet costs automatically.", "View posted fleet entries in Accounting -> Journal Entries filtered by the FLT journal."], "mobile": ["Open Home -> Accounting -> Settings -> Fleet Bridge.", "View the list of cost-type-to-account mappings.", "Managing fleet bridge mappings is done on the web."]}$kb$::jsonb
),
-- ── Journal Entry Attachments ───────────────────────────────────────────────
(
  'accounting', 'Journal Entry Attachments', '/accounting/entries/:id', 'AccountingScreen', 'Home -> Accounting -> Journal Entries -> (entry detail)', 'both',
  'Upload and manage file attachments on journal entries. Attachments can be added to draft and posted entries (the database trigger prevents changes on posted entries for security, but attachments are exempt). Supported formats include PDF, images, spreadsheets, and other documents. Each attachment records the file name, path, size, MIME type, and the user who uploaded it. Attachments are scoped to the entry''s company and branch.',
  $kb$["view_entry_attachments", "upload_attachment", "remove_attachment"]$kb$::jsonb,
  $kb$[{"label": "Upload Attachment", "location": "Journal Entry detail -> Attachments tab, upload button"}, {"label": "Remove", "location": "Per attachment action"}]$kb$::jsonb,
  $kb$["view_accounting", "manage_entry_attachments"]$kb$::jsonb,
  $kb${"web": ["Open a journal entry from Accounting -> Journal Entries.", "Switch to the Attachments tab.", "Click Upload Attachment and select a file.", "View the list of attachments with file name, size, and upload date.", "Click Remove on an attachment to delete it."], "mobile": ["Open Home -> Accounting -> Journal Entries -> tap an entry.", "Scroll to the Attachments section.", "Tap Upload to add a file from the device.", "Tap an attachment to preview or remove it."]}$kb$::jsonb
),
-- ── Goods in Transit ────────────────────────────────────────────────────────
(
  'accounting', 'Goods in Transit Accounting', '/accounting/settings', 'AccountingScreen', 'Home -> Accounting -> Settings -> Stock Valuation', 'both',
  'When goods move between warehouses via a transit location, the stock-account bridge posts separate journal entries for the transit leg. Shipping (internal to transit): Dr Goods in Transit (1220), Cr Inventory (1200). Receiving (transit to internal): Dr Inventory (1200), Cr Goods in Transit (1220). The value is computed from the move''s unit cost and quantity. This keeps the Goods in Transit account showing exactly what is on the road between warehouses at any time. The transit entries are posted in the STJ (Inventory Valuation) journal alongside regular stock move entries.',
  $kb$["view_transit_entries", "view_transit_account_balance"]$kb$::jsonb,
  $kb$[{"label": "Stock Valuation Status", "location": "Accounting -> Settings -> Stock Valuation section"}]$kb$::jsonb,
  $kb$["view_accounting", "manage_accounting_settings"]$kb$::jsonb,
  $kb${"web": ["Go to Accounting -> Settings -> Stock Valuation.", "When perpetual inventory valuation is enabled, goods-in-transit entries are posted automatically.", "View transit entries in Accounting -> Journal Entries filtered by STJ journal and source model stock_transit.", "Check the Goods in Transit account (1220) balance in the Trial Balance report to see what is currently in transit."], "mobile": ["Open Home -> Accounting -> Settings -> Stock Valuation.", "Transit accounting status is shown alongside the stock valuation status.", "Transit entries are visible in the Journal Entries list on mobile."]}$kb$::jsonb
)
ON CONFLICT DO NOTHING;
