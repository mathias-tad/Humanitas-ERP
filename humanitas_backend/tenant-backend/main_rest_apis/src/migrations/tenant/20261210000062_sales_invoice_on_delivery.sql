-- ==============================================================================
-- Automated invoice upon shipment (featureslist §4): Sales Settings choose what happens when an
-- order's delivery is done: no invoice (off), a draft invoice, or a posted invoice. Idempotent.
-- ==============================================================================
ALTER TABLE sales_settings ADD COLUMN IF NOT EXISTS invoice_on_delivery VARCHAR(8) NOT NULL DEFAULT 'off';
DO $$ BEGIN
  ALTER TABLE sales_settings ADD CONSTRAINT chk_sales_settings_invoice_on_delivery CHECK (invoice_on_delivery IN ('off', 'draft', 'post'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'sales', 'Invoice on shipment', '/sales/settings', 'SalesOrdersScreen', 'Home -> Sales', 'web',
  'In Sales -> Settings, Invoice on shipment decides what happens when an order''s delivery is marked done: nothing (invoice by hand), a draft invoice for what can now be invoiced, or the invoice is posted at once. It follows the order''s invoicing policy (ordered or delivered quantities), never makes a second invoice while a draft is waiting, and if posting fails (for example the e-invoicing service) the draft stays and the order notes why.',
  $kb$["set_invoice_on_shipment"]$kb$::jsonb,
  $kb$[{"label": "Invoice on shipment", "location": "Sales -> Settings"}]$kb$::jsonb,
  $kb$["edit_sales_settings", "validate_transfers"]$kb$::jsonb,
  $kb${"web": ["Open Sales -> Settings and choose Invoice on shipment: Off, Draft or Post.", "Mark an order's delivery done: the order shows the invoice made for it."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions, button_locations = EXCLUDED.button_locations,
  required_permissions = EXCLUDED.required_permissions, step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
