-- ==============================================================================
-- AI knowledge (rule 20): VoIP & Contact Center, web and mobile. Idempotent.
-- ==============================================================================
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'voip', 'VoIP Call Log & Softphone', '/voip/calls', 'VoipCallsScreen', 'Home -> All modules -> VoIP & Calls', 'both',
  'Searchable call log for inbound, outbound, and mobile Phone Companion calls, plus the floating WebRTC softphone dock available on every page with click-to-call from Contacts and CRM Leads, incoming-call screen pop, call recordings, and CSV export.',
  $kb$["place_call", "log_call", "edit_call_notes", "delete_call", "export_calls_csv", "listen_recording"]$kb$::jsonb,
  $kb$[{"label": "Softphone", "location": "Bottom-right floating dock (every page)"}, {"label": "Log a call / Export CSV", "location": "VoIP -> Call Log (top right)"}, {"label": "Phone icon", "location": "Contacts & CRM Leads phone column"}]$kb$::jsonb,
  $kb$["view_calls", "create_calls", "edit_calls", "delete_calls", "export_calls", "view_call_recordings"]$kb$::jsonb,
  $kb${"web": ["Click the Softphone pill in the bottom-right corner on any page, or click the phone icon next to a number in Contacts or CRM Leads.", "Use Mute, Hold, Transfer, or Hang up during a live call, or click Open matching record on the incoming screen pop.", "Open VoIP -> Call Log to filter by direction or status, add call notes, listen to recordings (with view_call_recordings), log a manual call, or export CSV."], "mobile": ["Open Home -> All modules -> VoIP & Calls.", "Tap the Phone Companion icon in the app bar to opt in and log cellular calls automatically or via the Log call sheet.", "Tap any call's phone button to launch the native dialer, or tap the cloud upload icon to sync queued offline calls."]}$kb$::jsonb
),
(
  'voip', 'VoIP Contact Center & Reports', '/voip/contact-center', 'VoipCallsScreen', 'Home -> All modules -> VoIP & Calls', 'web',
  'Live contact center queue board showing waiting calls, agent availability states (Available, Busy, Wrap-up, Offline), daily answered/missed/abandoned metrics, scheduled callbacks, and VoIP analytics reports.',
  $kb$["set_agent_state", "schedule_callback", "complete_callback", "view_voip_reports"]$kb$::jsonb,
  $kb$[{"label": "Available / Busy / Wrap-up / Offline", "location": "VoIP -> Contact Center (top right)"}, {"label": "Schedule Callback", "location": "VoIP -> Contact Center -> Scheduled Callbacks"}]$kb$::jsonb,
  $kb$["view_contact_center", "create_calls", "view_voip_reports"]$kb$::jsonb,
  $kb${"web": ["Open VoIP -> Contact Center to update your agent availability state and monitor waiting calls and today's KPIs.", "Click Schedule Callback to create a follow-up call reminder and click Call now when due.", "Open VoIP -> Reports to review call volumes, answer rates, average handle/wait time, and export CSV."], "mobile": ["View and filter your call log on mobile under VoIP & Calls; use the web Contact Center and Reports pages for live queue wallboards and date-range analytics."]}$kb$::jsonb
),
(
  'voip', 'VoIP & PBX Settings', '/voip/settings', NULL, NULL, 'web',
  'Per-company telephony configuration supporting Generic SIP/WebRTC (Asterisk, FreePBX, 3CX, Ethio Telecom), Twilio, and Africa''s Talking with encrypted credentials, connection testing, company DID numbers, call queues, recording policy, and retention days.',
  $kb$["update_voip_settings", "test_voip_connection", "manage_voip_numbers", "manage_voip_queues"]$kb$::jsonb,
  $kb$[{"label": "Test connection", "location": "VoIP -> VoIP Settings (top right)"}, {"label": "Save Settings", "location": "VoIP -> VoIP Settings (bottom right)"}]$kb$::jsonb,
  $kb$["view_voip_settings", "edit_voip_settings", "view_voip_extensions", "edit_voip_extensions"]$kb$::jsonb,
  $kb${"web": ["Open VoIP -> VoIP Settings and choose your provider (Generic SIP/WebRTC, Twilio, or Africa's Talking).", "Enter your WSS/SIP domain or API credentials (encrypted at rest), set the recording policy and retention days, and click Save Settings.", "Click Test connection to verify your provider settings, and add company DID numbers and call queues below."], "mobile": ["VoIP provider and PBX settings are configured on the web under VoIP -> VoIP Settings."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
