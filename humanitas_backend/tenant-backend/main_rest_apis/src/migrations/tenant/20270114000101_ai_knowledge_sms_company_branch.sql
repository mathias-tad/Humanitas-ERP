-- AI knowledge base (AGENTS.md rule 20): SMS gateway per company and per branch (featureslist §25). Idempotent.
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES (
  'settings', 'SMS per company and branch', '/settings/sms', NULL, NULL, 'web',
  'Settings -> SMS has a default gateway for every company, and a company or a branch may have its own: its own provider (AfroMessage, GeezSMS, Twilio or an HTTPS gateway), sender name, API token and daily limit. A text goes through the gateway of the branch it is sent for, else its company''s, else the default; "Gateway for" at the top picks which one you are setting, and the Gateways table shows what each company and branch uses. A new own gateway starts empty (the token above it is not copied) and is off until its token is entered; Send test SMS tests the gateway you picked. "Use the gateway above" removes a company''s or branch''s own gateway. Only users with every company may change the default. Every change is in the audit log; Messages sent shows the company and branch of each text.',
  $kb$["view_general_settings", "edit_general_settings"]$kb$::jsonb,
  $kb$[{"label": "Gateway for", "location": "Top of Settings -> SMS"}, {"label": "Gateways", "location": "Table under the gateway form"}, {"label": "Use the gateway above", "location": "Next to Save, for a company or branch with its own gateway"}]$kb$::jsonb,
  $kb$["edit_general_settings"]$kb$::jsonb,
  $kb${"web": ["Open Settings -> SMS.", "In Gateway for, pick the company or the branch.", "Choose its provider, paste its API token and enter its sender name.", "Click Save, then Send test SMS to your phone.", "Switch SMS on and Save. Use the gateway above to go back to the company's or the default gateway."], "mobile": ["SMS gateways are set on the web app: Settings -> SMS. Texts from the app go through the gateway of their branch or company automatically."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
