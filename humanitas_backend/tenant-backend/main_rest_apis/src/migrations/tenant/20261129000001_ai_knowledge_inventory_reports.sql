-- ==============================================================================
-- AI knowledge base (AGENTS.md rule 20): Inventory reports (featureslist §2; Odoo Inventory ->
-- Reporting, and more). The reports read the existing ledger, quants, valuation layers, lots and
-- stocktakes, so no new table: the company/branch scope of those tables applies (rule 16).
-- Idempotent.
-- ==============================================================================
CREATE INDEX IF NOT EXISTS idx_inventory_moves_done_state ON inventory_moves (done_at) WHERE state = 'done';
CREATE INDEX IF NOT EXISTS idx_inventory_counts_posted ON inventory_counts (posted_at) WHERE state = 'posted';

INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'inventory', 'Inventory Reports', '/inventory/reports', 'InventoryReportsScreen', 'Home -> Quick Actions -> Stock reports', 'both',
  'Six inventory reports, each filtered by warehouse (and product, category or dates where it applies) and exported to CSV. Valuation: what the stock is worth by product, category or warehouse, each product at its own costing method (FIFO from its open valuation layers, AVCO from its running average, Standard at its cost price), today or at the end of any past day from the ledger; it also lists products whose valuation layers do not hold the stock on hand (the valuation engine is behind). Moves analysis: a pivot of done moves, rows and columns chosen from product, category, warehouse, type, direction, source, partner, day, week or month, counting quantity, value or number of moves. Aging: how old the stock on hand is (0-30, 31-60, 61-90, 91-180, over 180 days), from the receipts it came in on, first in first out. Slow movers: dead stock (nothing went out in the window), slow stock (more days of cover than the limit) and moving stock, with days of cover and turnover. Expiring lots: lots still in stock that are expired or expire within the chosen days, with where they are and their value. Stocktake variance: every posted stocktake with its accuracy and the value gained and lost, the products that were off (repeat offenders off in two or more counts) and the accuracy of each person who counted. Values need view_stock_valuation; without it the reports show quantities only.',
  $kb$["view_inventory_reports", "stock_valuation", "valuation_at_date", "moves_analysis", "stock_aging", "slow_movers", "expiring_lots", "stocktake_variance", "export_inventory_reports"]$kb$::jsonb,
  $kb$[{"label": "Valuation / Moves / Aging / Slow movers / Expiring / Stocktake variance", "location": "Tabs at the top of Inventory -> Reports (view_inventory_reports)"}, {"label": "At date", "location": "Valuation tab, next to the warehouse filter"}, {"label": "Rows / Columns / Measure", "location": "Moves tab"}, {"label": "Export", "location": "Top-right of Inventory -> Reports, exports the open tab (export_inventory_reports)"}]$kb$::jsonb,
  $kb$["view_inventory_reports", "export_inventory_reports", "view_stock_valuation"]$kb$::jsonb,
  $kb${"web": ["Go to Inventory -> Reports (/inventory/reports) and pick a tab.", "Valuation: choose how to group (product, category or warehouse) and, to see a past day, set At date. Products listed under Valuation check have layers that do not match the stock.", "Moves: choose the rows, the columns and what to count, and the dates.", "Aging and Slow movers: pick a warehouse; on Slow movers set the window and the cover limit, and filter Dead or Slow.", "Expiring: set Within days; expired lots come first. Stocktake variance: set the dates to audit posted counts.", "Click Export to download the open report as CSV."], "mobile": ["In the app open Home -> Quick Actions -> Stock reports.", "Swipe between Valuation, Aging, Slow movers, Expiring and Variance; pull down to refresh."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
