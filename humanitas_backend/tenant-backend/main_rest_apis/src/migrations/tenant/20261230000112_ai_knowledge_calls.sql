-- ==============================================================================
-- AI knowledge base (AGENTS.md rule 20): voice and video calls in chat. Idempotent.
-- ==============================================================================
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'messaging', 'Voice and video calls in chat', '/chat', 'ChatScreen', 'Chat -> open a conversation -> call buttons', 'both',
  'Direct chats and groups (not channels) have Voice call and Video call buttons in their header. Everyone else in the conversation is rung on every open window and phone; answering on one stops the others ringing. A video call can be answered with voice only. Nobody answering for 45 seconds is a missed call; in a direct call, the other person declining ends it. In the call: mute, camera off and on (video calls), screen sharing from the web (a screen, window or tab, in place of the camera; Stop sharing puts the camera back), chat with the people in the call (web: the chat panel in the call window; app: Chat shrinks the call to a bar and opens the conversation; tap the bar to return), and hang up. Group calls take up to 8 people. Every call leaves a line in the chat, such as Missed voice call or Video call · 3:12. The browser or the app asks for the microphone (and camera) the first time.',
  $kb$["use_messaging"]$kb$::jsonb,
  $kb$[{"label": "Voice call / Video call", "location": "Header of a direct chat or group"}, {"label": "Mute, Camera, Share your screen, Chat, Hang up", "location": "Bottom of the call window"}, {"label": "Answer / Voice / Decline", "location": "Incoming call card, top of the screen"}]$kb$::jsonb,
  $kb$["use_messaging"]$kb$::jsonb,
  $kb${"web": ["Open the chat and a direct conversation or group.", "Click Voice call or Video call in its header and allow the microphone (and camera).", "In a video call, click Share your screen to show a screen, window or tab; click it again to stop.", "Click Chat to type to the people in the call; Hang up ends your part."], "mobile": ["Open Chat and a conversation.", "Tap the phone or camera icon and allow the microphone (and camera).", "Tap Chat to type while talking; tap the bar at the top to return to the call.", "Tap the red button to hang up."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
