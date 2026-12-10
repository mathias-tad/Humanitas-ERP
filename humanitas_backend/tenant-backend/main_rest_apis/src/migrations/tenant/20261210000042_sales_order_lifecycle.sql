-- ==============================================================================
-- Sales order lifecycle (featureslist §4 "Sales Orders (SO) Lifecycle"):
--  * Sales settings: what happens when a customer has overdue invoices (off / warn on the order /
--    block shipping their goods) and how many days after the due date an invoice counts as overdue.
--  * AI knowledge for stock reservation on confirmation, the overdue check and the order progress.
-- Idempotent.
-- ==============================================================================
ALTER TABLE sales_settings ADD COLUMN IF NOT EXISTS overdue_check VARCHAR(8) NOT NULL DEFAULT 'off';
ALTER TABLE sales_settings ADD COLUMN IF NOT EXISTS overdue_grace_days INTEGER NOT NULL DEFAULT 0;
DO $$ BEGIN
  ALTER TABLE sales_settings ADD CONSTRAINT chk_sales_settings_overdue_check CHECK (overdue_check IN ('off', 'warn', 'block'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE sales_settings ADD CONSTRAINT chk_sales_settings_overdue_grace_days CHECK (overdue_grace_days BETWEEN 0 AND 365);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'sales', 'Order progress, stock reservation and overdue invoices', '/sales/orders', 'SalesOrdersScreen', 'Home -> Sales -> an order', 'both',
  'A sales order shows where it is: Quotation, Sales order, Picking, Packed, Shipped, Invoiced, Paid. When Inventory is used, confirming the order creates its delivery from the warehouse that can send the most from free stock (the order''s branch first on a tie) and reserves that stock at once, so nobody else sells it; the delivery and the order show how much is reserved, and Check availability on the delivery reserves what arrived later. Reserved stock is released when the delivery is done or cancelled. In Sales Settings the company chooses what happens when a customer has overdue invoices: off, warn (the order shows the overdue invoices) or block (the delivery to the customer cannot be marked done until they are paid; people with permission to ship to customers with overdue invoices can still ship, and it is noted on the order). Grace days delay when an invoice counts as overdue.',
  $kb$["view_order_progress", "check_availability", "unreserve_stock", "set_overdue_check", "override_overdue_dispatch"]$kb$::jsonb,
  $kb$[{"label": "Progress", "location": "Top of a sales order"}, {"label": "Overdue invoices", "location": "Banner on the sales order"}, {"label": "Check availability / Unreserve", "location": "Inventory -> Transfers -> a delivery"}, {"label": "Customers with overdue invoices", "location": "Sales -> Settings"}]$kb$::jsonb,
  $kb$["view_sales_orders", "confirm_sales_orders", "edit_transfers", "validate_transfers", "edit_sales_settings", "override_overdue_dispatch"]$kb$::jsonb,
  $kb${"web": ["Confirm a quotation: the delivery is created from the best warehouse and its stock is reserved; the order shows Reserved per product.", "Open the delivery and click Check availability when more stock has arrived, or Unreserve to give the stock back.", "In Sales -> Settings, set Customers with overdue invoices to Warn or Block and the grace days.", "With Block, a delivery to a customer with overdue invoices cannot be marked done; someone allowed to ship to customers with overdue invoices can still do it."], "mobile": ["Open Home -> Sales and tap an order to see its progress and any overdue invoices.", "Open Inventory -> To do and the delivery to check what is reserved."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
