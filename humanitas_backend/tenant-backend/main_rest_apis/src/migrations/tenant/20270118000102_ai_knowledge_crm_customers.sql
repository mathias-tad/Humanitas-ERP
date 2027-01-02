-- AI knowledge base (AGENTS.md rule 20): CRM duplicate detection, company hierarchy, customer health scores,
-- quotation discount approval, click-to-call and SMS. Idempotent.
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES (
  'crm', 'Duplicate Detection & Merge', '/crm/health-scores', 'CrmHealthScoresScreen', 'CRM -> Health & Scores -> Duplicates', 'both',
  'Detects potential duplicate customers by phonetic name matching (soundex), email, phone and TIN. Shows a list of possible matches for a selected customer, with a Merge button that calls the existing merge endpoint. The merge refuses different TINs and keeps accounting history on the original.',
  $kb$["view_crm_customers", "merge_crm_customers"]$kb$::jsonb,
  $kb$[{"label": "Find Duplicates", "location": "Select a customer to see duplicates"}, {"label": "Merge", "location": "Next to each duplicate row"}]$kb$::jsonb,
  $kb$["view_crm_customers"]$kb$::jsonb,
  $kb${"web": ["Open CRM -> Health & Scores.", "Switch to the Duplicate Detection tab.", "Select a customer to scan.", "Review potential duplicates.", "Click Merge to combine duplicate into the selected customer."], "mobile": ["Open CRM -> Health & Scores.", "Switch to the Duplicate Detection tab.", "Select a customer.", "Review and tap Merge."]}$kb$::jsonb
), (
  'crm', 'Company Hierarchy', '/crm/health-scores', 'CrmHealthScoresScreen', 'CRM -> Health & Scores -> Hierarchy', 'both',
  'Shows the parent-subsidiary-branch-office hierarchy of a company contact using contacts.parent_id. Displays a tree with ancestors (going up to the holding company) and descendants (subsidiaries and branch offices). Maximum depth is 10 levels. The recursive query applies company scope at every level so users never see contacts outside their allowed scope. Setting a parent that would create a cycle is refused.',
  $kb$["view_crm_customers"]$kb$::jsonb,
  $kb$[{"label": "View Hierarchy", "location": "Select a company contact to see its tree"}]$kb$::jsonb,
  $kb$["view_crm_customers"]$kb$::jsonb,
  $kb${"web": ["Open CRM -> Health & Scores.", "Switch to the Company Hierarchy tab.", "Select a company contact.", "See the hierarchy tree with ancestors and descendants."], "mobile": ["Open CRM -> Health & Scores.", "Switch to Hierarchy tab.", "Select a company.", "View the tree."]}$kb$::jsonb
), (
  'crm', 'Customer Health Scores', '/crm/health-scores', 'CrmHealthScoresScreen', 'CRM -> Health & Scores', 'both',
  'Calculates and displays a customer health and churn risk score based on 5 factors: recent activity (25%), order frequency and value (25%), payment timeliness (20%), complaint history (15%) and NPS/feedback (15%). Scores are classified as healthy (>=70), at_risk (40-69) or churning (<40). Each factor shows its individual score and weight so users understand why the overall score is what it is.',
  $kb$["view_crm_health_scores", "calculate_crm_health_scores"]$kb$::jsonb,
  $kb$[{"label": "Recalculate", "location": "Next to each customer row"}, {"label": "Risk filter", "location": "Top bar dropdown"}]$kb$::jsonb,
  $kb$["view_crm_health_scores"]$kb$::jsonb,
  $kb${"web": ["Open CRM -> Health & Scores.", "See the Health Scores tab with all customers and their scores.", "Filter by risk level (healthy, at_risk, churning).", "Click Recalculate to refresh a score."], "mobile": ["Open CRM -> Health & Scores.", "See scores list.", "Filter by risk.", "Tap Recalculate."]}$kb$::jsonb
), (
  'crm', 'Quotation Discount Approval', '/crm/opportunities/:id', 'CrmOpportunityDetailScreen', 'CRM -> Opportunities -> detail -> Discount Approval', 'both',
  'When a sales person wants to offer a discount on an opportunity, they submit a discount approval request through the approval engine (workflow_type sales_discount). The request includes the discount percentage and an optional reason. When the approval is approved, the discount is applied to the quotation. When rejected or still pending, confirming the quotation with that discount is blocked.',
  $kb$["request_crm_discount_approval", "view_crm_discount_approvals"]$kb$::jsonb,
  $kb$[{"label": "Request Discount Approval", "location": "Opportunity detail"}, {"label": "View Approvals", "location": "Opportunity detail"}]$kb$::jsonb,
  $kb$["view_crm_discount_approvals"]$kb$::jsonb,
  $kb${"web": ["Open an opportunity in CRM -> Opportunities.", "Click Request Discount Approval.", "Enter the discount percentage and reason.", "Submit. The approval appears in the Approvals system."], "mobile": ["Open an opportunity.", "Tap Request Discount Approval.", "Enter details and submit."]}$kb$::jsonb
), (
  'crm', 'Call and SMS from customer cards', '/crm/customers/:id', 'CrmCustomerDetailScreen', 'CRM -> Customers -> detail -> Call / SMS', 'both',
  'On the web, the Call button on a customer or lead opens the VoIP softphone and dials the number; it shows only when VoIP is set up, and the call is logged to the record. The mobile app has no Call button here yet. SMS sends a text message through the SMS gateway to one of the contact''s own numbers (phone or mobile), with a per-user throttle. SMS requires the send_crm_sms permission. Email reminders send activity reminders by email based on the user''s notification preference.',
  $kb$["view_crm_customers", "send_crm_sms", "view_crm_leads"]$kb$::jsonb,
  $kb$[{"label": "Call", "location": "Customer or lead detail header"}, {"label": "SMS", "location": "Customer or lead detail header"}]$kb$::jsonb,
  $kb$["view_crm_customers"]$kb$::jsonb,
  $kb${"web": ["Open a customer or lead.", "Click Call to dial through the softphone (when VoIP is set up).", "Click the message icon to send an SMS.", "Type the message and send."], "mobile": ["Open a customer or lead.", "Tap the message icon to SMS."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions;
