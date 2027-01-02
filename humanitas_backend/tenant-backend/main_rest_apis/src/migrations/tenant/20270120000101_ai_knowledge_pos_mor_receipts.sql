-- AI knowledge base (AGENTS.md rule 20): POS final receipts only after MoR's IRN, and the list of
-- sales waiting for MoR (featureslist §39, Offline Resilience). Idempotent.
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES (
  'pos', 'Receipts waiting for MoR', '/pos', 'POS Terminal', 'POS -> Terminal', 'both',
  'When e-invoicing is on, a POS sale gets its final receipt only after MoR has registered it and given it an IRN (the receipt then shows the IRN and MoR''s QR code). The till keeps selling while MoR does not answer: such sales are sent again automatically and listed under MoR pending (web: the button in the terminal header with the number of sales; mobile: the receipt icon in the terminal''s top bar). The list shows, for each sale, why it waits: the invoice is being made, it waits to be sent to MoR by accounting (POS auto-send off), MoR is not answering, or MoR refused it with the reason. Registered sales whose receipt is not printed yet are listed with Print receipt. Every print is recorded; a reprint says COPY. When e-invoicing is off, receipts print at once as before.',
  $kb$["view_pos_orders", "create_pos_orders", "send_einvoices", "edit_pos_orders"]$kb$::jsonb,
  $kb$[{"label": "MoR pending", "location": "POS terminal header (web) or the receipt icon in the top bar (mobile)"}, {"label": "Print receipt", "location": "After the sale, or in MoR pending next to a registered sale"}, {"label": "Send to MoR", "location": "MoR pending, for a sale waiting to be sent (needs send_einvoices)"}, {"label": "Retry invoice", "location": "MoR pending, when the invoice could not be made (needs edit_pos_orders)"}]$kb$::jsonb,
  $kb$["view_pos_orders", "create_pos_orders"]$kb$::jsonb,
  $kb${"web": ["Finish the sale as usual.", "If the sale screen says Waiting for MoR, start the next sale; the receipt button turns on when the IRN arrives.", "Later, click MoR pending in the terminal header.", "Click Print receipt next to a registered sale."], "mobile": ["Finish the sale as usual.", "If it says Waiting for MoR, go on selling.", "Tap the receipt icon in the terminal's top bar.", "Tap Receipt next to a registered sale to share or print it."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
