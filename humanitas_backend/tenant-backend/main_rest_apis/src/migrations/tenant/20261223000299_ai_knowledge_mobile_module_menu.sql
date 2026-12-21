-- ==============================================================================
-- AI knowledge (rule 20): mobile module menu & new list+detail screens. Idempotent.
-- ==============================================================================
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES (
  'platform', 'Mobile Module Menu', '/home', 'ModuleLauncherSheet', 'Home -> All modules (or top-right grid icon)', 'mobile',
  'Full-height module command center on the phone. Groups subscribed modules by area (All, People, Operations, Commercial, Finance, Logistics, Platform), shows recent modules first, marks the currently open module, and exposes up to three quick-link screens per module filtered by your permissions. Search matches module names, descriptions, screen titles, and keywords. Also provides quick access to Credit Notes, Delivery Orders, Stock Movements, and Vendor Prices.',
  $kb$["search_modules", "filter_by_area", "open_module", "open_quick_link"]$kb$::jsonb,
  $kb$[{"label": "All modules (grid icon)", "location": "Home -> App bar top right"}, {"label": "All modules", "location": "Home -> Modules section header"}, {"label": "Quick-link chips", "location": "Module Launcher Sheet -> inside each module card"}]$kb$::jsonb,
  $kb$[]$kb$::jsonb,
  $kb${"mobile": ["On Home, tap the grid icon in the top-right app bar or tap All modules next to Modules.", "Use the search box to find a module or screen by name or keyword (such as credit notes, delivery orders, stock movements, or vendor prices).", "Tap an area chip (People, Operations, Commercial, Finance, Logistics, Platform) to narrow the list.", "Tap a module card to open its home screen, or tap a quick-link chip to jump straight to that screen."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
