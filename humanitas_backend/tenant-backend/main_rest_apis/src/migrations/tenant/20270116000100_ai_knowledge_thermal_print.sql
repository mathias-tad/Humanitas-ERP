-- AI knowledge base (AGENTS.md rule 20): MoR documents on receipt printers (featureslist §39). Idempotent.
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES (
  'invoicing', 'Print on a receipt printer (80 / 58 mm)', '/invoicing/invoices', 'InvoiceDetailScreen', 'Invoicing -> Invoices -> an invoice -> Print', 'both',
  'Invoices, credit and debit notes and cash receipts print on A4 or on an 80 mm or 58 mm receipt roll. The roll shows the same MoR content as A4: seller with TIN and VAT number, document number, Gregorian and Ethiopian dates, IRN or RRN with the system number (or the not registered warning), the buyer''s TIN for B2B sales, the lines, the MoR totals, the amount in words, the payment method and the QR code. The web print page remembers the last paper on this device; the customer''s public link has a Receipt size button and starts in it on a phone.',
  $kb$["view_invoices", "print_invoices"]$kb$::jsonb,
  $kb$[{"label": "Paper (A4 / Receipt 80 mm / Receipt 58 mm)", "location": "Top of the print page (web)"}, {"label": "Print on", "location": "Sheet after Print on the invoice or receipt (mobile)"}, {"label": "Receipt size", "location": "Top of the customer's public document page"}]$kb$::jsonb,
  $kb$["view_invoices"]$kb$::jsonb,
  $kb${"web": ["Open the invoice and click Print.", "Choose Receipt 80 mm or Receipt 58 mm at the top.", "Click Print or save as PDF and pick the receipt printer."], "mobile": ["Open the invoice or the payment and tap Print.", "Choose Receipt 80 mm or Receipt 58 mm.", "Pick the receipt printer in the print dialog."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
