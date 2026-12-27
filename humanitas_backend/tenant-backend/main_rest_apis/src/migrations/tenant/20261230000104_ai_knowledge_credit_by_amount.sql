-- ==============================================================================
-- AI knowledge base (AGENTS.md rule 20): crediting part of a product's price (price adjustment)
-- and notes for invoices MoR does not know yet. Idempotent.
-- ==============================================================================
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'invoicing', 'Credit notes by amount (price adjustment)', '/invoicing/credit-notes', 'InvoiceDetailScreen', 'Invoicing -> Invoices -> open an invoice', 'both',
  'A credit note can give back units (goods returned or not delivered, at the invoice price) or, per line, an amount before VAT: a price adjustment for a discount, a defect or a late delivery, while the goods stay with the customer. The product''s VAT is added, so the credit''s tax matches the invoice''s; the credit note gets one line "Price adjustment: <product>" and takes no units back (stock, returns and the order''s invoiced quantities do not change). Per line the dialog offers Quantity (units back), New price (the price it should have been: the difference times the quantity is worked out, for example (100 - 90) x 10 = 100) and Amount (the total to give back on all units of the line); or one amount spread over all lines by their value, each with its own VAT. Only the products credited are on the note. On each line all credit notes together never exceed its value before VAT: after 150 back on a 1,000 line, at most 850 is left, in units or as an amount. A debit note charges only the extra: listing the invoice''s products starts them at price 0, and posting refuses lines with no price or quantity. With e-invoicing on, a credit or debit note needs the IRN of its invoice: send the invoice to MoR first.',
  $kb$["create_credit_notes", "post_invoices", "send_einvoices"]$kb$::jsonb,
  $kb$[{"label": "Credit note", "location": "Header of a posted invoice"}, {"label": "What to credit: everything / line by line / one amount spread over all lines", "location": "Credit note dialog"}, {"label": "Credit by: Quantity / New price / Amount", "location": "Each line of the credit note dialog (line by line)"}, {"label": "Send to MoR", "location": "Header of the invoice, before its notes are posted"}]$kb$::jsonb,
  $kb$["create_credit_notes"]$kb$::jsonb,
  $kb${"web": ["Open the posted invoice and click Credit note.", "Type the reason (MoR prints it) and choose What to credit.", "Line by line: on each product choose Quantity (units back), New price (the price it should have been) or Amount (the total to give back on all its units, before VAT); lines left empty are not on the note.", "Or choose One amount spread over all lines and type the total before VAT; the dialog shows each product's share with VAT.", "Click Create credit note, check the draft and Post it; with e-invoicing click Send to MoR (the invoice must be registered first)."], "mobile": ["Open Invoicing -> Invoices and tap the invoice: its credit notes are listed at the bottom, a price adjustment shows as Price adjustment: <product>.", "Create credit notes on the web."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
