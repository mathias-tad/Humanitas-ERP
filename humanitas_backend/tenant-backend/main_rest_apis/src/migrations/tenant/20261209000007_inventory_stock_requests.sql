-- ==============================================================================
-- Stock requests between warehouses (featureslist §2 "Transfer requisition"; Odoo has no
-- requisition in Community, this goes further).
--  * A warehouse asks another for stock: the products and quantities it needs, by when and why.
--  * draft -> submitted -> approved (an internal transfer is created from the supplying
--    warehouse, through transit when the company uses it) or rejected (with the reason);
--    a draft or submitted request can be cancelled. Whoever asked cannot approve their own
--    request (owners and admins excepted).
--  * The lines are kept on the request as JSON (product, quantity asked, quantity approved,
--    note): they are a snapshot of what was asked and decided, never edited after approval.
-- Company/branch scope (rule 16): a root document; wired by 20261209000008_inventory_stock_requests_scope.sql.
-- Idempotent.
-- ==============================================================================
CREATE TABLE IF NOT EXISTS inventory_stock_requests (
    id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name                      VARCHAR(30)  NOT NULL,
    state                     VARCHAR(20)  NOT NULL DEFAULT 'draft'
                              CHECK (state IN ('draft', 'submitted', 'approved', 'rejected', 'cancelled')),
    requesting_warehouse_id   UUID NOT NULL REFERENCES inventory_warehouses(id),
    supplying_warehouse_id    UUID REFERENCES inventory_warehouses(id),
    needed_by                 DATE,
    reason                    TEXT,
    lines                     JSONB        NOT NULL DEFAULT '[]'::jsonb,
    requested_by              UUID,
    submitted_at              TIMESTAMPTZ,
    decided_by                UUID,
    decided_at                TIMESTAMPTZ,
    decision_note             TEXT,
    transfer_id               UUID REFERENCES inventory_transfers(id) ON DELETE SET NULL,
    company_id                UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id                 UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by                UUID,
    updated_by                UUID,
    created_at                TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at                TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT chk_inventory_stock_requests_two_warehouses
      CHECK (supplying_warehouse_id IS NULL OR supplying_warehouse_id <> requesting_warehouse_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_inventory_stock_requests_name
    ON inventory_stock_requests (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid), name);
CREATE INDEX IF NOT EXISTS idx_inventory_stock_requests_state ON inventory_stock_requests (state);
CREATE INDEX IF NOT EXISTS idx_inventory_stock_requests_company_id ON inventory_stock_requests (company_id);
CREATE INDEX IF NOT EXISTS idx_inventory_stock_requests_branch_id ON inventory_stock_requests (branch_id);

INSERT INTO inventory_sequences (kind, prefix, next_number) VALUES ('request', 'WH/REQ/', 1) ON CONFLICT DO NOTHING;

-- AI knowledge base (AGENTS.md rule 20).
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'inventory', 'Stock requests between warehouses', '/inventory/stock-requests', 'StockRequestsScreen', 'Home -> Quick Actions -> Requests', 'both',
  'A warehouse asks another warehouse for stock (WH/REQ/00001): the products and quantities it needs, by when and why. The request is a draft until it is submitted; then someone who may approve stock requests (not the person who asked, unless an owner or admin) approves it, choosing the supplying warehouse and the quantity to send of each line (less than asked, or nothing), or rejects it with a reason. Approving creates the internal transfer from the supplying warehouse to the requesting one (shipped through transit when the company uses it); the request then shows whether the goods are waiting to be shipped, on the road or received. Each line shows how much the supplying warehouse has on hand. A draft or submitted request can be cancelled. Requests are made on the web; on mobile they can be seen, submitted, approved and rejected.',
  $kb$["view_stock_requests", "create_stock_requests", "edit_stock_requests", "approve_stock_requests", "cancel_stock_requests", "submit_stock_request", "reject_stock_request"]$kb$::jsonb,
  $kb$[{"label": "New request", "location": "Top-right of Inventory -> Stock Requests (/inventory/stock-requests)"}, {"label": "Submit", "location": "Request page (draft)"}, {"label": "Approve / Reject", "location": "Request page (submitted)"}, {"label": "Transfer", "location": "Request page after approval: opens the internal transfer"}, {"label": "Requests", "location": "Mobile: Home -> Quick Actions -> Requests"}]$kb$::jsonb,
  $kb$["view_stock_requests", "create_stock_requests", "edit_stock_requests", "approve_stock_requests", "cancel_stock_requests"]$kb$::jsonb,
  $kb${"web": ["Go to Inventory -> Stock Requests and click New request.", "Choose the warehouse that needs the stock, optionally the warehouse to ask and the date it is needed by, add the products and quantities and the reason, then save and Submit.", "An approver opens the request, checks what the supplying warehouse has on hand, sets the quantities to send (or 0) and clicks Approve, or Reject with a reason.", "Approving creates the internal transfer; open it from the request to ship it."], "mobile": ["Open Home -> Quick Actions -> Requests.", "Tap a request to see its lines and what the supplying warehouse has.", "Tap Submit on a draft, or Approve / Reject on a submitted request."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
