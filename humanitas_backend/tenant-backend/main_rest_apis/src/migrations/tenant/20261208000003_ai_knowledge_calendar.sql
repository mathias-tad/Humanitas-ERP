-- ==============================================================================
-- AI knowledge base (AGENTS.md rule 20): the per-user calendar and the date pickers that show
-- both the Gregorian and the Ethiopian date (featureslist §26). Shared by HR and ERP. Idempotent.
-- ==============================================================================
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'settings', 'My calendar (Gregorian or Ethiopian) and date pickers with both dates', '/settings/appearance', 'ProfileScreen', 'Home -> Profile -> My calendar', 'both',
  'Each person chooses which calendar comes first: Gregorian (G.C.) or Ethiopian (ዓ.ም). The choice is saved for the person, so it is the same on the web and on every phone. Every date field opens a picker in that calendar with the other calendar''s date under each day (for example 8 December 2026 shows ኅዳር 29), a switch to browse the months of the other calendar (Pagume included), and Today and Clear. The chosen date is shown in both calendars under the field. Dates are still saved the same way, so reports and other people see the same day whatever calendar they use.',
  $kb$["choose_my_calendar", "pick_date_in_ethiopian_calendar", "pick_date_in_gregorian_calendar"]$kb$::jsonb,
  $kb$[{"label": "My calendar", "location": "Settings -> Appearance (/settings/appearance), first card"}, {"label": "My calendar", "location": "Profile screen in the mobile app, Account & Security card, above Logout"}, {"label": "Gregorian / ኢትዮጵያ", "location": "Top of every date picker, switches the months shown"}, {"label": "Previous month / Next month", "location": "Arrows on both sides of the month title in the date picker"}]$kb$::jsonb,
  $kb$[]$kb$::jsonb,
  $kb${"web": ["Open Settings -> Appearance.", "Under My calendar choose Gregorian or Ethiopian; it is saved at once.", "Click any date field: the picker opens in your calendar and shows the other calendar's date under each day; use the switch at the top to browse the other calendar."], "mobile": ["Open your Profile.", "Tap My calendar and choose Gregorian or Ethiopian.", "Tap any date field: the picker opens in your calendar with the other calendar's date under each day; use the switch at the top to browse the other calendar, then tap OK."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
