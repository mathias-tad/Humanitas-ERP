-- AI knowledge (AGENTS.md rule 20): Telebirr QR and card terminal payments at the POS. Idempotent.
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
  ('pos', 'POS Telebirr QR payment', '/pos/terminal', 'PosTerminalScreen', 'Home -> POS -> Terminal', 'both',
   'In the POS payment dialog, Telebirr shows a QR code for the customer to scan and pay with their phone. With Telebirr API settings on the payment method, the payment is confirmed automatically; without them the cashier confirms it by hand once it arrives. A QR code expires after 5 minutes. Store credit payments never make a Telebirr QR code.',
   $kb$["generate_telebirr_qr", "check_payment_status", "confirm_manually", "cancel_payment"]$kb$::jsonb,
   $kb$[{"label": "Generate QR Code", "location": "POS payment dialog, after choosing Telebirr"}, {"label": "Check Status / Confirm Manually", "location": "Under the QR code"}]$kb$::jsonb,
   $kb$["create_pos_orders"]$kb$::jsonb,
   $kb${"web": ["Add items and click Pay (F2).", "Choose Telebirr and check the amount.", "Click Generate QR Code and let the customer scan it.", "Click Check Status, or Confirm Manually once paid.", "Click Validate Payment."], "mobile": ["Add items and tap Pay.", "Choose Telebirr and tap Generate QR Code.", "Tap Check, or Confirm once paid.", "Tap Complete Payment."]}$kb$::jsonb),
  ('pos', 'POS card terminal payment', '/pos/terminal', 'PosTerminalScreen', 'Home -> POS -> Terminal', 'both',
   'Sends the amount to a card terminal (Ingenico, PAX or Verifone) set on the card payment method (terminal address and port). The customer taps, inserts or swipes the card; the cashier checks the result or confirms by hand. A terminal request expires after 3 minutes.',
   $kb$["send_to_terminal", "check_terminal", "confirm_manually", "cancel_payment"]$kb$::jsonb,
   $kb$[{"label": "Send to Terminal", "location": "POS payment dialog, after choosing Card"}, {"label": "Check / Confirm", "location": "Under the terminal status"}]$kb$::jsonb,
   $kb$["create_pos_orders"]$kb$::jsonb,
   $kb${"web": ["Add items and click Pay (F2).", "Choose Card and click Send to Terminal.", "Let the customer pay on the terminal, then click Check or Confirm.", "Click Validate Payment."], "mobile": ["Add items and tap Pay.", "Choose Card and tap Send to Terminal.", "Tap Check or Confirm.", "Tap Complete Payment."]}$kb$::jsonb)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
