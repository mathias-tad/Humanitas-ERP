-- ==============================================================================
-- AI knowledge base (AGENTS.md rule 20): credit and debit notes on mobile, the Paid tab. Idempotent.
-- ==============================================================================
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'invoicing', 'Credit and debit notes on mobile', '/invoicing/invoices', 'InvoiceDetailScreen', 'Launcher -> Sales -> Invoices -> open a posted invoice', 'mobile',
  'On a posted invoice the app has Credit note and Debit note, as on the web. Credit note: a reason (printed and sent to MoR), then what to credit: Everything still creditable, By line (per line units, the price it should have been, or an amount before VAT, with the working shown) or One amount spread over the lines in proportion; the total with VAT is shown, and a draft credit note opens to check and post. Debit note: a reason and whether to start from the invoice''s lines; the draft opens, Edit lines sets the extra per line (for example the price difference) and removes lines that charge nothing, then Post. With e-invoicing the invoice must be registered with MoR first (MoR 7021).',
  $kb$["create_credit_notes", "edit_invoices", "post_invoices"]$kb$::jsonb,
  $kb$[{"label": "Credit note / Debit note", "location": "Buttons under a posted invoice"}, {"label": "Edit lines", "location": "Buttons under a draft"}]$kb$::jsonb,
  $kb$["create_credit_notes"]$kb$::jsonb,
  $kb${"mobile": ["Open Invoices and tap a posted invoice.", "Tap Credit note, give the reason, choose Everything, By line or One amount, then Create the draft credit note.", "Or tap Debit note, give the reason and create the draft; tap Edit lines to type the extra and remove the rest; save and Post."]}$kb$::jsonb
),
(
  'invoicing', 'Paid invoices tab', '/invoicing/invoices', 'InvoicesScreen', 'Launcher -> Sales -> Invoices -> Paid', 'both',
  'The invoices list has a Paid tab with the invoices that are fully paid (their payments are on Customer payments). Partly paid invoices stay in To pay.',
  $kb$["view_invoices"]$kb$::jsonb,
  $kb$[{"label": "Paid", "location": "Tabs of the invoices list"}]$kb$::jsonb,
  $kb$["view_invoices"]$kb$::jsonb,
  $kb${"web": ["Open Accounting -> Customers -> Invoices.", "Click the Paid tab."], "mobile": ["Open Invoices.", "Tap Paid."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
