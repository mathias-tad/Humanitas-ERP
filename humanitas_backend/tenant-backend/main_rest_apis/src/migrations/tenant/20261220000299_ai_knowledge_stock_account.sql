-- ==============================================================================
-- AI knowledge (rule 20): inventory valuation in the ledger (stock_account bridge), web and mobile.
-- Idempotent (upsert).
-- ==============================================================================
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES (
  'accounting', 'Inventory Valuation in the Ledger', '/accounting/settings', 'AccountingScreen', 'Home -> Accounting -> Settings -> Inventory valuation', 'both',
  'Choose how stock reaches the ledger. Manual (default): stock is not posted and vendor bills go to expenses. Perpetual: from a start date every valued stock move posts in the STJ journal at the cost the valuation engine gave it (FIFO, AVCO at the average, standard cost): receipts Dr Inventory / Cr Goods received not yet billed, deliveries Dr Cost of goods sold / Cr Inventory, returns, counts, adjustments and scrap against Inventory adjustments and scrap, and standard-cost purchase price differences. Vendor bills of storable products then debit Goods received not yet billed instead of an expense. The opening stock on the start date is posted once against the suspense account (or an account the accountant picks), and a check compares the Inventory account with the stock value. The start date cannot change once stock has been posted.',
  $kb$["set_inventory_valuation_mode", "set_inventory_valuation_start", "post_stock_entries", "post_opening_stock", "check_inventory_account"]$kb$::jsonb,
  $kb$[{"label": "Inventory valuation (Manual / Perpetual) and Start date", "location": "Accounting -> Settings -> Inventory valuation card"}, {"label": "Post now", "location": "Accounting -> Settings -> Inventory valuation card"}, {"label": "Post opening stock", "location": "Accounting -> Settings -> Inventory valuation card"}]$kb$::jsonb,
  $kb$["view_accounting", "manage_accounting_settings", "run_accounting_sync"]$kb$::jsonb,
  $kb${"web": ["Open Accounting -> Accounting Settings and find the Inventory valuation card.", "Choose Perpetual and a start date (on or after the accounting start date, after the lock date), then click Save.", "Click Post opening stock to post what the stock was worth on the start date (choose the counterpart account if it should not be Suspense).", "Click Post now to post waiting stock moves; the card shows what waits, moves waiting for the valuation engine, and whether the Inventory account matches the stock value."], "mobile": ["Open Home -> Accounting -> Settings tab.", "The Inventory valuation card shows the mode, start date, what waits and the inventory check.", "Tap Post now to post waiting stock moves."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
