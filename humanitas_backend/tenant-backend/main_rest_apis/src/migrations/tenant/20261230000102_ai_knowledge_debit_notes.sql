-- ==============================================================================
-- AI knowledge base (AGENTS.md rule 20): debit notes (charge more on a posted invoice) and when
-- credit and debit notes can be issued. Idempotent.
-- ==============================================================================
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'invoicing', 'Debit notes', '/invoicing/debit-notes', 'InvoiceDetailScreen', 'Invoicing -> Invoices -> open an invoice', 'both',
  'A debit note (DINV/2026/00001) charges the customer more on a posted invoice: a price that was too low, transport, extra work. It can be issued at any payment stage, whether the invoice is unpaid, partly paid or fully paid, and is a new amount to collect with its own payments and MoR receipts. A credit note works the other way: on an unpaid invoice it reduces what is owed, on a paid one the customer is refunded or keeps store credit. Both need the reason MoR prints, keep the invoice''s customer, and with e-invoicing are registered with MoR (DEB or CRE) against the invoice''s IRN, so the invoice must be registered first. An invoice with debit notes cannot be reset to draft or cancelled until they are cancelled.',
  $kb$["create_credit_notes", "post_invoices", "register_invoice_payments", "send_einvoices"]$kb$::jsonb,
  $kb$[{"label": "Debit note", "location": "Header of a posted invoice, next to Credit note"}, {"label": "Start from this invoice's lines", "location": "Debit note dialog"}, {"label": "Post", "location": "Header of the draft debit note"}, {"label": "Debit notes", "location": "Invoices list tabs and the Accounting / Invoicing menu"}]$kb$::jsonb,
  $kb$["create_credit_notes"]$kb$::jsonb,
  $kb${"web": ["Open the posted invoice (Invoicing or Accounting -> Invoices -> All).", "Click Debit note, type the reason (MoR prints it) and, to charge more on the same items, tick Start from this invoice's lines.", "On the draft debit note, add or change the lines and prices to charge, then Save.", "Click Post: it gets its number (DINV/...), and with e-invoicing click Send to MoR.", "Register its payment like an invoice's; each payment is its own MoR receipt.", "To give money back instead, use Credit note on the invoice."], "mobile": ["Open Invoicing -> Invoices and tap the invoice: its credit and debit notes are listed at the bottom.", "Tap a debit note to see it, its payments and its MoR status; create and post debit notes on the web."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
