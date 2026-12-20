-- ==============================================================================
-- AI knowledge (rule 20): tenant brand colour & theme across web and mobile.
-- Idempotent (upsert).
-- ==============================================================================
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES (
  'settings', 'Workspace Brand Theme & Colours', '/settings/appearance', 'HumanitasApp', 'Automatic on app start and login', 'both',
  'Configure the workspace primary brand colour, border radius, and font in Settings -> Appearance. Changing the brand colour updates the web app (via CSS theme tokens in light and dark mode) and the mobile Flutter app (loaded on app start and login and cached offline for instant startup).',
  $kb$["pick_brand_preset", "set_custom_brand_color", "set_border_radius", "save_theme_settings"]$kb$::jsonb,
  $kb$[{"label": "Primary Color presets & custom value", "location": "Settings -> Appearance -> Primary Color"}, {"label": "Save", "location": "Settings -> Appearance -> bottom-right Save button"}]$kb$::jsonb,
  $kb$["view_general_settings", "edit_general_settings"]$kb$::jsonb,
  $kb${"web": ["Open Settings -> Appearance (/settings/appearance).", "Choose one of the Primary Color presets or enter a custom OKLCH or #hex color.", "Optionally adjust Border Radius and Font Family, then click Save. All web pages and charts immediately adopt the new brand colour."], "mobile": ["The mobile app automatically fetches the saved tenant theme from /api/v1/settings/theme on login and app startup and caches it locally so it opens in the brand colour offline."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
