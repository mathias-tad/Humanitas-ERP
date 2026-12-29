-- ==============================================================================
-- AI knowledge (rule 20): VoIP v2 features (web + mobile). Idempotent.
-- ==============================================================================
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'voip', 'Phone Companion QR Pairing & Offline Sync', '/voip/settings', 'VoipCallsScreen', 'Home -> All modules -> VoIP & Calls', 'both',
  'Links an Android or iOS phone to the employee PC web session via QR code for live incoming-call screen pops, PC click-to-call through the paired phone, Android call-recorder import, iPhone dictated voice notes, and Wi-Fi-only / battery-saver offline upload controls.',
  $kb$["start_companion_pairing", "confirm_companion_pairing", "dial_on_paired_phone", "import_companion_recording"]$kb$::jsonb,
  $kb$[{"label": "Generate Pairing QR", "location": "VoIP -> VoIP Settings -> Phone Companion Pairing"}, {"label": "Pair PC with QR code", "location": "Mobile -> VoIP & Calls (AppBar QR icon)"}]$kb$::jsonb,
  $kb$["view_calls", "create_calls", "edit_calls"]$kb$::jsonb,
  $kb${"web": ["Open VoIP -> VoIP Settings and click Generate Pairing QR.", "In the Softphone dock, click the smartphone icon next to Call to ring out via your paired phone."], "mobile": ["Open VoIP & Calls and tap the QR icon in the top bar to pair with your PC.", "Tap the preferences slider icon to enable Wi-Fi-only uploads, battery-saver pause, or Android call-recorder import."]}$kb$::jsonb
),
(
  'voip', 'IVR Builder, Wallboard, Campaigns & Metering', '/voip/contact-center', 'VoipCallsScreen', 'Home -> All modules -> VoIP & Calls', 'web',
  'Multi-language drag-and-drop IVR builder with Ethiopian holidays, skills-based queues, GSM gateway setup, LCR routing & failover, contact center wallboard with SLA %, supervisor listen/whisper/barge, outbound campaigns with DNC list, usage metering, and AI post-call summaries.',
  $kb$["manage_ivrs", "manage_lcr_routes", "monitor_calls", "manage_campaigns", "manage_dnc", "view_voip_metering"]$kb$::jsonb,
  $kb$[{"label": "Listen / Whisper / Barge", "location": "VoIP -> Contact Center -> Active & Waiting Calls"}, {"label": "Create Campaign / Add DNC", "location": "VoIP -> Contact Center"}]$kb$::jsonb,
  $kb$["view_contact_center", "monitor_calls", "edit_voip_extensions", "view_voip_reports"]$kb$::jsonb,
  $kb${"web": ["Open VoIP -> VoIP Settings to build IVR menus, configure GSM/Telnyx/Vonage/Ethio Telecom trunks, and set LCR routes.", "Open VoIP -> Contact Center to view wallboard SLA %, monitor active calls (Listen/Whisper/Barge), manage DNC numbers, and dial outbound campaign leads.", "Open VoIP -> Reports to inspect FCR %, abandonment rate, provider minutes, AI minutes, and recording storage."], "mobile": ["Use VoIP & Calls on mobile for Phone Companion logging, offline sync, and native dialer click-to-call."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
