-- ==============================================================================
-- AI knowledge base (AGENTS.md rule 20): manual sending to MoR and Point of Sale auto-send
-- (featureslist §39). Web and mobile steps and the send_einvoices permission. Idempotent.
-- Uses the ai_knowledge_entries columns every other knowledge migration uses (feature_name,
-- page_purpose, step_by_step_instructions...); the table has no title/summary/content columns.
-- ==============================================================================
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'invoicing', 'Send invoices, credit notes and payment receipts to MoR', '/invoicing/invoices', 'InvoicesScreen', 'Home -> Invoicing -> Invoices', 'both',
  'Posted invoices, credit notes and payment receipts wait as Ready until a user with permission sends them to the Ministry of Revenue (MoR) with Send to MoR, one by one or several at once. Only Point of Sale may send automatically, when switched on in E-invoicing Settings. Payments made with Store Credit never get a MoR receipt, since no money is collected.',
  $kb$["send_einvoices", "view_invoices", "manage_einvoicing"]$kb$::jsonb,
  $kb$[{"label": "Send to MoR", "location": "Top bar of a posted invoice or credit note on /invoicing/invoices/:id"}, {"label": "Send to MoR (bulk)", "location": "Action bar after selecting rows on /invoicing/invoices"}, {"label": "Send to MoR (receipt)", "location": "Next to each payment line of a registered invoice"}, {"label": "Send Point of Sale documents to MoR automatically", "location": "E-invoicing Settings"}]$kb$::jsonb,
  $kb$["send_einvoices", "view_invoices"]$kb$::jsonb,
  $kb${"web": ["Open Invoicing -> Invoices, or open a posted invoice.", "Filter by Waiting for MoR to see posted documents that are Ready or Refused.", "Click Send to MoR on one invoice, or select several rows and click Send to MoR (sending stops at the first refusal).", "For a payment receipt, click Send to MoR next to the payment line once the invoice is registered (Store Credit payments never get a receipt).", "To let Point of Sale send by itself, open E-invoicing Settings and switch on Send Point of Sale receipts and invoices to MoR automatically."], "mobile": ["Open Invoicing -> Invoices in the app.", "Tap a posted invoice that is Ready or Refused and tap Send to MoR.", "On a registered invoice with payments, tap Send to MoR next to the payment line to register its receipt."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
