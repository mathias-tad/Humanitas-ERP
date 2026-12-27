-- ==============================================================================
-- AI knowledge base (AGENTS.md rule 20): line discounts typed as a fixed amount, the product toggle
-- "Available in Point of Sale" and opening a chosen record from any form. Idempotent.
-- ==============================================================================
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'invoicing', 'Line discounts as a fixed amount', '/invoicing/settings', NULL, NULL, 'web',
  'Invoicing -> Settings -> "Line discounts typed as" chooses how the Discount column of invoices is filled in: Percent (the default, for example 5 %) or Amount (a fixed amount off the line before VAT, for example 50; the percent it comes to is shown under it). A fixed discount is kept exactly as typed and the tax is worked out on the line after it, so the invoice and MoR show the same cents. A discount bigger than the line is refused. When part of a line is credited, its fixed discount is shared in proportion (3 of 10 units take 3/10 of it). Changing the setting changes only how new discounts are typed; saved invoices keep theirs.',
  $kb$["edit_invoicing_settings", "create_invoices"]$kb$::jsonb,
  $kb$[{"label": "Line discounts typed as: Percent / Amount", "location": "Invoicing -> Settings"}, {"label": "Discount (or Disc. %)", "location": "Lines table of a draft invoice"}]$kb$::jsonb,
  $kb$["edit_invoicing_settings"]$kb$::jsonb,
  $kb${"web": ["Go to Invoicing -> Settings (/invoicing/settings).", "Set Line discounts typed as to Amount and save.", "Open a draft invoice: the Discount column takes an amount per line, and shows the percent it comes to.", "Post the invoice; the total is worked out on the line after the discount."]}$kb$::jsonb
),
(
  'products', 'Available in Point of Sale (product toggle)', '/products', 'ProductFormScreen', 'Products -> open a product -> Edit', 'both',
  'Each product has toggles for where it can be used: Can be sold (sales orders, invoices, POS), Can be purchased (purchase orders, vendor bills) and Available in Point of Sale (shown on the POS terminal). The POS terminal lists only products that can be sold and are available in POS; turning the toggle off hides the product from the till without stopping it being sold on invoices. New products are available in POS by default. Variants follow their product.',
  $kb$["edit_product"]$kb$::jsonb,
  $kb$[{"label": "Can be sold / Can be purchased / Available in Point of Sale", "location": "Product form, Sales and purchase section"}]$kb$::jsonb,
  $kb$["edit_products"]$kb$::jsonb,
  $kb${"web": ["Open Products and click a product (or open it from any form, see below).", "Turn Available in Point of Sale off or on and save.", "The POS terminal shows the change the next time it loads products."], "mobile": ["Open Products, tap the product and tap Edit.", "Turn Available in Point of Sale off or on and save.", "The POS terminal in the app lists only products that can be sold and are available in POS; a scanned product that is not gets a message."]}$kb$::jsonb
),
(
  'platform', 'Open a chosen record from any form', '/', NULL, NULL, 'web',
  'Wherever a product, customer or other record is chosen in a form (an invoice line, a sales order, a vendor bill), the open button (arrow) next to the field opens that record in a side panel without leaving the page. With the edit permission it can be changed there and saved; without it the record opens read-only. The field shows the new name after saving.',
  $kb$["open_record"]$kb$::jsonb,
  $kb$[{"label": "Open (arrow button)", "location": "Right of a record field such as Product or Customer"}]$kb$::jsonb,
  $kb$["view_products"]$kb$::jsonb,
  $kb${"web": ["In a form, choose a product (or customer) in its field.", "Click the arrow button right of the field.", "Change the record in the side panel and save, or close the panel to go back."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
