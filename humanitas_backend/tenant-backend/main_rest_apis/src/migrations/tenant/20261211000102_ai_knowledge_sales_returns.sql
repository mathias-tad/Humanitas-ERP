-- ==============================================================================
-- AI knowledge base (AGENTS.md rule 20): Customer Returns (RMA), Inspection,
-- Refunds & Store Credit (featureslist §4). Idempotent.
-- ==============================================================================
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'sales', 'Customer Returns (RMA) & Refunds', '/sales/returns', 'ReturnsScreen', 'Home -> Quick Actions -> Returns', 'both',
  'Manage Return Merchandise Authorizations (RMA/2026/00001 per company and year) from sales orders or posted invoices, approve customer return transfers, inspect received items into restock, scrap, or replacement delivery, and resolve with a credit note, refund payment (Cash, Bank Transfer, Telebirr, M-Pesa, Cheque/CPO, Store Credit), or replacement.',
  $kb$["view_returns", "create_returns", "approve_returns", "inspect_returns", "refund_customers", "export_returns"]$kb$::jsonb,
  $kb$[{"label": "New Return", "location": "Top toolbar on /sales/returns, or Returns smart button on Sales Order / Invoice"}, {"label": "Approve / Receive / Inspect / Resolve", "location": "Action bar on the RMA detail page /sales/returns/:id"}, {"label": "Export CSV", "location": "Top-right toolbar on /sales/returns"}, {"label": "Store Credit", "location": "Customer details and Register Payment dialog on /invoicing/invoices/:id"}]$kb$::jsonb,
  $kb$["view_returns", "create_returns", "approve_returns", "inspect_returns", "refund_customers", "export_returns"]$kb$::jsonb,
  $kb${"web": ["Open Sales -> Returns (/sales/returns) or click the Returns smart button on a Sales Order or Invoice.", "Create an RMA selecting the customer, order/invoice, return quantities (capped at delivered less already returned), and reason.", "Click Approve to create the Inventory return transfer, Receive when goods arrive, Inspect to split quantities into Restock / Scrap / Replacement, and Resolve to issue a Credit Note, Refund payment, or Store Credit voucher."], "mobile": ["Open Home -> Quick Actions -> Returns (or open a Sales Order and tap Return).", "Create an RMA or tap an open RMA to view details.", "Warehouse staff can tap Record Inspection on a received RMA to enter Restock, Scrap, and Replacement quantities."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
