-- AI knowledge base (AGENTS.md rule 20): CRM customer enrichment, feedback, service requests, reminders. Idempotent.
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES (
  'crm', 'CRM Customers', '/crm/customers', 'CrmCustomersScreen', 'CRM -> Customers', 'both',
  'An enriched view of contacts with the customer role. Each customer shows open deals, pipeline value, last activity, activity count, account manager and category alongside the contact details. CRM -> Customers lets you search, filter by category, see at a glance who needs attention, and open a customer for the full picture.',
  $kb$["view_crm_opportunities"]$kb$::jsonb,
  $kb$[{"label": "Search", "location": "Top bar"}, {"label": "Category filter", "location": "Top bar dropdown"}, {"label": "Open customer", "location": "Click a row"}]$kb$::jsonb,
  $kb$["view_crm_opportunities"]$kb$::jsonb,
  $kb${"web": ["Open CRM -> Customers.", "Search or filter by category.", "Click a customer to see the detail page."], "mobile": ["Open CRM -> Customers.", "Search or filter.", "Tap a customer to see details."]}$kb$::jsonb
), (
  'crm', 'Customer Detail', '/crm/customers/:id', 'CrmCustomerDetailScreen', 'CRM -> Customers -> detail', 'both',
  'The full picture of a customer: stats cards (open deals, won deals, pipeline value, won revenue, last activity, total activities), the list of deals, related companies (parent, subsidiary, partner) and a feedback tab. Add or remove related companies and open any linked deal.',
  $kb$["view_crm_opportunities", "edit_crm_opportunities"]$kb$::jsonb,
  $kb$[{"label": "Add related company", "location": "Related section header"}, {"label": "Remove related", "location": "Each related row"}]$kb$::jsonb,
  $kb$["view_crm_opportunities"]$kb$::jsonb,
  $kb${"web": ["Open CRM -> Customers and click a customer.", "See stats, deals and related companies.", "Click Add related to link a subsidiary or partner."], "mobile": ["Open a customer from the CRM Customers list.", "Swipe between tabs for Deals, Related, Feedback."]}$kb$::jsonb
), (
  'crm', 'Merge Customers', '/crm/customers', 'CrmCustomersScreen', 'CRM -> Customers -> Merge', 'both',
  'Merges two duplicate customer contacts into one. All CRM leads, opportunities, activities, complaints, feedback, related companies, sales orders and invoices are moved from the merged contact to the kept contact. The merged contact is archived.',
  $kb$["merge_crm_customers"]$kb$::jsonb,
  $kb$[{"label": "Merge", "location": "Customer list toolbar or customer detail header"}]$kb$::jsonb,
  $kb$["merge_crm_customers"]$kb$::jsonb,
  $kb${"web": ["Open CRM -> Customers.", "Select the customer to keep and click Merge.", "Pick the duplicate to merge in and confirm.", "All records move to the kept customer."], "mobile": ["Open a customer and tap Merge.", "Pick the duplicate.", "Confirm the merge."]}$kb$::jsonb
), (
  'crm', 'Customer Feedback', '/crm/feedback', 'CrmFeedbackScreen', 'CRM -> Feedback', 'both',
  'Tracks customer feedback with NPS scoring. Each entry has a type (general, NPS, CSAT, post-resolution), a score from 1 to 10, an optional comment and optionally links to a contact or complaint. The summary shows the Net Promoter Score, average score, and breakdown by type.',
  $kb$["view_crm_feedback", "create_crm_feedback", "delete_crm_feedback"]$kb$::jsonb,
  $kb$[{"label": "Submit Feedback", "location": "Top bar or customer detail feedback tab"}, {"label": "Delete", "location": "Each feedback row"}]$kb$::jsonb,
  $kb$["view_crm_feedback"]$kb$::jsonb,
  $kb${"web": ["Open CRM -> Feedback.", "See the NPS summary at the top.", "Click Submit Feedback to add an entry.", "Filter by type, contact or date."], "mobile": ["Open CRM -> Feedback.", "See the NPS card.", "Tap + to submit feedback."]}$kb$::jsonb
), (
  'crm', 'Service Requests', '/crm/complaints', 'CrmComplaintsScreen', 'CRM -> Complaints', 'both',
  'Service requests use the same system as complaints with request_type set to service_request. Filter between All, Complaints and Service Requests using the type tabs. Creating a service request is the same as a complaint but with request_type service_request.',
  $kb$["view_crm_complaints", "create_crm_complaints"]$kb$::jsonb,
  $kb$[{"label": "Type filter tabs", "location": "Above the complaints list"}, {"label": "New Service Request", "location": "Top bar"}]$kb$::jsonb,
  $kb$["view_crm_complaints"]$kb$::jsonb,
  $kb${"web": ["Open CRM -> Complaints.", "Click the Service Requests tab.", "Click New to create a service request."], "mobile": ["Open CRM -> Complaints.", "Switch to the Service Requests tab.", "Tap + to create one."]}$kb$::jsonb
), (
  'crm', 'Activity Reminders', '/crm/activities', 'CrmActivitiesScreen', 'CRM -> Activities', 'both',
  'When creating or editing a CRM activity you can set a reminder (5 min, 15 min, 30 min, 1 hour, 1 day before the due time). The system sends an in-app notification when the time comes, subject to the user''s crm_activity_reminder notification preference.',
  $kb$["view_crm_activities", "create_crm_activities", "edit_crm_activities"]$kb$::jsonb,
  $kb$[{"label": "Reminder dropdown", "location": "Activity create/edit form"}]$kb$::jsonb,
  $kb$["create_crm_activities"]$kb$::jsonb,
  $kb${"web": ["Open or create an activity.", "Set the Reminder dropdown (None, 5 min, 15 min, 30 min, 1 hour, 1 day).", "Save. You will get a notification before the due time."], "mobile": ["Open or create an activity.", "Pick a reminder time.", "Save."]}$kb$::jsonb
), (
  'crm', 'Email Communication Tracking', '/crm/activities', 'CrmActivitiesScreen', 'CRM -> Activities', 'both',
  'Email activities can store the email metadata: message ID, from, to and subject. This links the activity to the email thread and shows the email trail on the lead, deal or customer timeline.',
  $kb$["view_crm_activities", "create_crm_activities"]$kb$::jsonb,
  $kb$[{"label": "Email fields", "location": "Activity form when type is email"}]$kb$::jsonb,
  $kb$["create_crm_activities"]$kb$::jsonb,
  $kb${"web": ["Create an activity with type Email.", "Fill in the email from, to and subject fields.", "Save to log the email on the record."], "mobile": ["Create an Email activity.", "Fill in the email fields.", "Save."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
