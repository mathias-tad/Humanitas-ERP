-- ==============================================================================
-- Standard costing with variance reporting (featureslist §2).
--  * inventory_cost_variances keeps, per product:
--      - 'purchase_price': a receipt of a product valued at standard cost, at a price other than its
--        standard: (actual − standard) × quantity (positive = paid more, unfavourable);
--      - 'revaluation': the standard changed while stock was on hand:
--        (new − old) × quantity on hand in that warehouse (positive = stock worth more).
--  * Rows are never edited: they are the audit trail of the stock value that standard costing moves
--    out of the stock (and, once Accounting is subscribed, what its stock_account bridge posts).
-- Company/branch scope (rule 16): wired by 20261210000021_inventory_cost_variances_scope.sql.
-- Idempotent.
-- ==============================================================================
CREATE TABLE IF NOT EXISTS inventory_cost_variances (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kind           VARCHAR(20)   NOT NULL CHECK (kind IN ('purchase_price', 'revaluation')),
    product_id     UUID          NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    warehouse_id   UUID          REFERENCES inventory_warehouses(id) ON DELETE SET NULL,
    move_id        UUID          REFERENCES inventory_moves(id) ON DELETE SET NULL,
    transfer_id    UUID          REFERENCES inventory_transfers(id) ON DELETE SET NULL,
    partner_name   VARCHAR(255),
    quantity       NUMERIC(18,4) NOT NULL,
    -- The standard at the time (for a revaluation: the new standard).
    standard_cost  NUMERIC(18,4) NOT NULL,
    -- What was paid (purchase price) or the previous standard (revaluation).
    actual_cost    NUMERIC(18,4),
    amount         NUMERIC(18,2) NOT NULL,
    company_id     UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id      UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by     UUID,
    created_at     TIMESTAMPTZ   NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_inventory_cost_variances_product    ON inventory_cost_variances (product_id);
CREATE INDEX IF NOT EXISTS idx_inventory_cost_variances_created_at ON inventory_cost_variances (created_at);
CREATE INDEX IF NOT EXISTS idx_inventory_cost_variances_company_id ON inventory_cost_variances (company_id);
CREATE INDEX IF NOT EXISTS idx_inventory_cost_variances_branch_id  ON inventory_cost_variances (branch_id);

-- AI knowledge base (AGENTS.md rule 20).
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'inventory', 'Standard costing and cost variances', '/inventory/reports', 'InventoryReportsScreen', 'Home -> Quick Actions -> Reports -> Cost variances', 'both',
  'A product whose costing method is Standard is valued at its cost price (the standard). When it is received at another price, the stock still enters at the standard and the difference is recorded as a purchase price variance: paid more than standard is unfavourable, paid less is favourable. When the cost price of a standard product is changed on the product, the stock on hand is revalued at the new standard in every warehouse and the revaluation is recorded. The Cost variances report shows the totals, each product with the average price really paid against its standard and a suggested new standard when it is more than 5% away, each vendor, each month and the revaluations; it can be exported. Values are shown only to people who may see stock values.',
  $kb$["view_cost_variances", "export_cost_variances", "set_costing_method_standard", "change_standard_cost"]$kb$::jsonb,
  $kb$[{"label": "Cost variances", "location": "Inventory -> Reports (/inventory/reports), Cost variances tab"}, {"label": "Export", "location": "Top-right of the Cost variances tab"}, {"label": "Costing method", "location": "Product -> Stock tab (Standard), or Inventory -> Settings -> Default costing"}, {"label": "Cost variances", "location": "Mobile: Home -> Quick Actions -> Reports -> Cost variances"}]$kb$::jsonb,
  $kb$["view_inventory_reports", "export_inventory_reports", "view_stock_valuation"]$kb$::jsonb,
  $kb${"web": ["Set the product's costing method to Standard (or make Standard the default in Inventory -> Settings) and set its cost price.", "Receive it at the price on the vendor's invoice: the stock enters at the standard and the difference is recorded.", "Open Inventory -> Reports -> Cost variances and pick the period to see the variance by product, vendor and month.", "When a product shows a suggested standard, change its cost price on the product: the stock on hand is revalued and the revaluation appears in the report."], "mobile": ["Open Home -> Quick Actions -> Reports and choose Cost variances.", "See the totals, the products furthest from their standard and the vendors."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
