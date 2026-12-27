-- ==============================================================================
-- AI knowledge base (AGENTS.md rule 20): calls ringing with the app closed, and screen sharing
-- from the phone. Idempotent.
-- ==============================================================================
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'messaging', 'Calls on the phone with the app closed', '/chat', 'Incoming call screen', 'Phone lock screen or notification -> Answer / Decline', 'mobile',
  'When someone calls, phones that are signed in to the app ring even when the app is closed or in the background. On Android a full-screen incoming-call screen appears (on the lock screen too): Answer opens the app straight into the call, Decline tells the caller. The screen goes away when the call is answered on another device, declined or over. On an iPhone a call notification with sound appears; tap it to open the app and answer. The phone must allow notifications from the app. Calls between different networks (office Wi-Fi and mobile data) use the server''s TURN relay when the administrator has turned it on.',
  $kb$["use_messaging"]$kb$::jsonb,
  $kb$[{"label": "Answer / Decline", "location": "Full-screen incoming-call screen (Android) or the call notification"}]$kb$::jsonb,
  $kb$["use_messaging"]$kb$::jsonb,
  $kb${"mobile": ["Allow notifications for the app when it asks (Android: also allow full-screen notifications in the app's settings).", "When a call rings with the app closed, tap Answer on the call screen; the app opens in the call.", "Tap Decline to let the caller know you cannot talk."]}$kb$::jsonb
),
(
  'messaging', 'Share your screen from the phone', '/chat', 'Call screen', 'Chat -> video call -> Share your screen', 'mobile',
  'In a video call the app can share the phone''s screen in place of the camera, so everyone sees what is on it. Android asks for permission first and shows a "Sharing your screen" notification while it lasts; an iPhone shares the app''s own screen. Tap the button again to stop and the camera comes back. Voice calls have no screen sharing.',
  $kb$["use_messaging"]$kb$::jsonb,
  $kb$[{"label": "Share your screen / Stop sharing your screen", "location": "Bottom of the call screen, in video calls"}]$kb$::jsonb,
  $kb$["use_messaging"]$kb$::jsonb,
  $kb${"mobile": ["Start or answer a video call.", "Tap Share your screen and allow screen capture.", "Tap Stop sharing your screen to show your camera again."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
