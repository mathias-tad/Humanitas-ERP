-- ==============================================================================
-- AI knowledge (rule 20): POS fast user switching via PIN or badge scan.
-- Idempotent (upsert).
-- ==============================================================================

-- POS User Switching
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES (
  'pos', 'POS Fast User Switching (PIN/Badge)', '/pos', 'PosTerminalScreen', 'Home -> POS -> Terminal', 'both',
  'Switch the active cashier on a POS terminal without closing the session. A cashier types a 4-6 digit numerical PIN on the on-screen pad or scans their barcode/NFC badge. The session stays open with the same register, orders and cash drawer; only the user identity changes. This enables shift handovers and shared terminals. The PIN is stored as a bcrypt hash; the badge code is a unique barcode printed on the cashier''s ID badge.',
  $kb$["switch_user_pin", "switch_user_badge", "set_pos_pin", "set_pos_badge_code"]$kb$::jsonb,
  $kb$[{"label": "Switch (F11)", "location": "POS Terminal -> top bar"}, {"label": "Set POS PIN", "location": "POS Settings -> My POS Profile"}, {"label": "Set Badge Code", "location": "POS Settings -> My POS Profile"}]$kb$::jsonb,
  $kb$["switch_pos_user"]$kb$::jsonb,
  $kb${"web": ["Open the POS terminal with an active session.", "Click Switch in the top bar or press F11.", "On the PIN pad, type the 4-6 digit PIN of the cashier taking over.", "Click Switch User. The terminal now operates as the new cashier.", "To set your PIN: go to POS Settings and enter a 4-6 digit PIN.", "To use badge scan: have an admin assign a badge code in POS Settings, then scan the badge instead of typing a PIN."], "mobile": ["Open the POS terminal with an active session.", "Tap the Switch User icon in the app bar.", "Enter the PIN on the number pad or scan your badge.", "Tap Switch User. The terminal now operates as the new cashier."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
