-- AI knowledge base (AGENTS.md rule 20): CRM executive analytics — revenue forecast, rotting deals, cohort report. Idempotent.
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES (
  'crm', 'Revenue Forecast Matrix', '/crm/reports', 'CrmReportsScreen', 'CRM -> Reports -> Forecast', 'both',
  'Groups open deals by probability buckets: Pipeline (0-30%), Best Case (31-60%), Committed (61-90%), Closed (91-100%). Shows total deals and revenue per bucket and the historical forecast accuracy (won revenue / forecasted revenue from the last year). Helps managers compare committed revenue against targets.',
  $kb$["view_crm_reports"]$kb$::jsonb,
  $kb$[{"label": "Date range filter", "location": "Top filter bar"}]$kb$::jsonb,
  $kb$["view_crm_reports"]$kb$::jsonb,
  $kb${"web": ["Open CRM -> Reports.", "Switch to the Forecast tab.", "Set the date range filter if needed.", "See the four probability buckets with deal counts and revenue.", "Check the historical accuracy percentage."], "mobile": ["Open CRM -> Reports.", "Switch to Forecast.", "View probability buckets and accuracy."]}$kb$::jsonb
), (
  'crm', 'Rotting Deals Alert', '/crm/reports', 'CrmReportsScreen', 'CRM -> Reports -> Rotting Deals', 'both',
  'Lists open opportunities that have been in the same pipeline stage longer than the configured threshold (default 14 days, from each stage''s rotting_days setting). Shows days in stage, owner, expected revenue and last activity date. Helps managers find deals that need attention.',
  $kb$["view_crm_reports"]$kb$::jsonb,
  $kb$[{"label": "Days threshold", "location": "Top filter bar"}]$kb$::jsonb,
  $kb$["view_crm_reports"]$kb$::jsonb,
  $kb${"web": ["Open CRM -> Reports.", "Switch to the Rotting Deals tab.", "Adjust the days threshold if needed.", "See deals stuck past the threshold, sorted by days in stage."], "mobile": ["Open CRM -> Reports.", "Switch to Rotting Deals.", "View stuck deals."]}$kb$::jsonb
), (
  'crm', 'Customer Cohort Analysis', '/crm/reports', 'CrmReportsScreen', 'CRM -> Reports -> Cohort', 'both',
  'Groups customers by the month or quarter they were created, then shows how many placed orders and how much revenue they generated in subsequent periods. Helps measure customer retention and lifetime value over time.',
  $kb$["view_crm_reports"]$kb$::jsonb,
  $kb$[{"label": "Granularity", "location": "Top filter bar (month or quarter)"}, {"label": "Date range filter", "location": "Top filter bar"}]$kb$::jsonb,
  $kb$["view_crm_reports"]$kb$::jsonb,
  $kb${"web": ["Open CRM -> Reports.", "Switch to the Cohort tab.", "Choose month or quarter granularity.", "Set the date range.", "See the cohort table with acquisition cohorts and their order activity over time."], "mobile": ["Open CRM -> Reports.", "Switch to Cohort.", "View the cohort table."]}$kb$::jsonb
)
ON CONFLICT DO NOTHING;
