-- AI knowledge base (AGENTS.md rule 20): a one-time code before MoR credentials change (featureslist §39). Idempotent.
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES (
  'invoicing', 'Code before changing MoR credentials', '/settings/e-invoicing', NULL, NULL, 'web',
  'Once MoR credentials are saved, changing the client id, client secret, API key, private key or its passphrase, the certificate, the MoR address or the environment needs a one-time code. When you save such a change, a window asks for the code: choose Email or SMS, and a 6-digit code is sent to the email or phone on your own user account. It works for 10 minutes, once, and after 5 wrong tries a new code is needed (at most 5 codes an hour). Only a hash of the code is stored, and the SMS log never shows it. Every code sent, wrong code and change is in the e-invoicing audit log.',
  $kb$["manage_einvoicing"]$kb$::jsonb,
  $kb$[{"label": "Send code by Email / SMS", "location": "The window that opens when saving changed MoR credentials"}, {"label": "Confirm", "location": "Same window, after entering the code"}]$kb$::jsonb,
  $kb$["manage_einvoicing"]$kb$::jsonb,
  $kb${"web": ["Open Settings -> E-invoicing -> Connection.", "Change the credential and click Save.", "In the window, choose Email or SMS and click Send code.", "Enter the 6-digit code and click Confirm."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
