-- AI knowledge (AGENTS.md rule 20): quick-create products and settling invoices at the POS. Idempotent.
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
  ('pos', 'POS quick-create product', '/pos/terminal', 'PosTerminalScreen', 'Home -> POS -> Terminal', 'both',
   'When a scanned barcode finds no product, a cashier allowed to create products can create it on the spot (name, price, barcode); it is added to the order and is sold in the POS from then on.',
   $kb$["create_product_at_pos"]$kb$::jsonb,
   $kb$[{"label": "Create & Add to Cart", "location": "Dialog that opens when a barcode is not found"}, {"label": "Create Product", "location": "Empty product grid (mobile)"}]$kb$::jsonb,
   $kb$["create_products"]$kb$::jsonb,
   $kb${"web": ["Scan the barcode; when it is not found, fill Name, Price and Barcode.", "Click Create & Add to Cart."], "mobile": ["Scan the barcode, or tap Create Product on an empty grid.", "Fill Name, Price and Barcode and confirm."]}$kb$::jsonb),
  ('pos', 'POS settle customer invoices', '/pos/terminal', 'PosTerminalScreen', 'Home -> POS -> Terminal', 'both',
   'With a customer chosen, a cashier allowed to register invoice payments can take payment for that customer''s open invoices at the register. The payment is recorded through Invoicing, so the invoice shows as paid or partly paid.',
   $kb$["settle_open_invoice"]$kb$::jsonb,
   $kb$[{"label": "Invoices", "location": "POS top bar when a customer is chosen (Ctrl+I)"}, {"label": "Receipt icon", "location": "Mobile POS app bar"}]$kb$::jsonb,
   $kb$["register_invoice_payments"]$kb$::jsonb,
   $kb${"web": ["Choose the customer and click Invoices (Ctrl+I).", "Pick the invoice, the payment method and the amount.", "Click Pay."], "mobile": ["Choose the customer and tap the receipt icon.", "Pick the invoice, the method and the amount, then pay."]}$kb$::jsonb)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
