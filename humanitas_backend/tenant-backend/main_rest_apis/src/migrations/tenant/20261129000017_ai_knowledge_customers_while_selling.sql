-- ==============================================================================
-- AI knowledge base (AGENTS.md rule 20): picking, creating and completing a customer without leaving
-- the sales order, invoice or POS ticket (featureslist §29 and §39). Idempotent.
-- ==============================================================================
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'contacts', 'Customers while selling', '/sales/orders', 'SalesOrdersScreen', 'Home -> Quick Actions -> Sales orders -> New quotation', 'both',
  'On a quotation, sales order or invoice (and POS), the Customer field searches the customers; typing a new name offers Create (in one step) and Create and edit (the customer form opens beside the page, which stays open). Under the field the page shows what the chosen transaction type needs from that customer: B2B, B2G and G2B need the 10-digit TIN, the MoR region and the city; EXP needs the TIN and the city; B2C, G2C and G2G need nothing. When something is missing, the fields to fill in appear right there with Save; the order or invoice then uses them (a draft invoice takes the customer''s details as they are when it is posted, and an order cannot be confirmed until they are there). Sellers can fill in only empty fields; changing a TIN or address that is already set needs someone who may edit contacts (Edit customer opens the full form beside the page).',
  $kb$["pick_customer", "create_customer_while_selling", "create_and_edit_customer", "fill_in_missing_customer_details", "edit_customer"]$kb$::jsonb,
  $kb$[{"label": "Customer", "location": "Top of a quotation, sales order or invoice: type to search, Create \"name\" or Create and edit (create_customers_while_selling)"}, {"label": "Missing for this sale type / Save", "location": "Under the Customer field when the customer lacks a TIN, region or city (edit_missing_customer_details)"}, {"label": "Edit customer", "location": "Under the Customer field (edit_contacts)"}]$kb$::jsonb,
  $kb$["view_contacts", "create_customers_while_selling", "edit_missing_customer_details", "edit_contacts"]$kb$::jsonb,
  $kb${"web": ["On a quotation or invoice, type the customer's name in Customer.", "Pick them, or click Create \"name\" to add them at once, or Create and edit to enter the TIN and address beside the page.", "Choose the sales type (B2C, B2B...). If the customer lacks what it needs, fill in the fields shown under the customer and click Save; then save, confirm or post as usual."], "mobile": ["On a new quotation, tap Customer: search, or tap Create to add a new customer with the TIN and address.", "If the sales type needs something the customer lacks, the missing fields show under the customer; fill them in and tap Save, without leaving the quotation."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
