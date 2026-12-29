-- AI knowledge base (AGENTS.md rule 20): comprehensive CRM module knowledge for all web pages and mobile screens.
-- Covers: Leads, Opportunities, Activities, Forecast, Teams, Complaints, Dashboard, Reports, Web Forms, Set-up,
-- and all mobile CRM screens (CrmScreen tabs, detail/form screens, complaints, teams, dashboard).

INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform,
  page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
-- ──────────────────────────────────────────────────────────────
-- 1. LEADS (web) — upsert over the original entry with the latest UI
-- ──────────────────────────────────────────────────────────────
(
  'crm', 'Leads', '/crm/leads', 'CrmScreen', 'Home -> Quick Actions -> CRM -> Leads', 'both',
  'Pipeline of potential customers before qualification. Each lead has a title (what they want), person and company, phone, email, city, source (walk-in, phone call, website, referral, Telegram, etc.), owner, and qualification scores (need, budget, timeline, decision maker, expected revenue). Status flow: New -> Contacted -> Qualified -> Converted or Lost (with a lost reason). Converting creates a customer contact (or uses an existing one) and an opportunity in the pipeline; open activities move to the opportunity. Every change and the time in each status is recorded on the history timeline. Without view_all_crm_records a person sees only the leads they own or created.',
  $kb$["create_lead", "assign_lead", "qualify_lead", "change_lead_status", "convert_lead", "mark_lead_lost", "archive_lead", "restore_lead", "export_leads", "import_leads", "log_follow_up", "plan_activity"]$kb$::jsonb,
  $kb$[{"label": "New lead", "location": "Top-right of the Leads page (create_crm_leads)"}, {"label": "Status tabs", "location": "Above the list: Open, New, Contacted, Qualified, Converted, Lost"}, {"label": "Convert", "location": "Lead drawer (edit_crm_leads)"}, {"label": "Mark as lost", "location": "Lead drawer, with the reason (edit_crm_leads)"}, {"label": "Export CSV", "location": "Top-right (export_crm_leads)"}, {"label": "Import", "location": "Top-right of the Leads page (create_crm_leads)"}, {"label": "Log follow-up", "location": "Top of the lead drawer and Follow-ups tab (edit_crm_leads)"}]$kb$::jsonb,
  $kb$["view_crm_leads", "create_crm_leads", "edit_crm_leads", "delete_crm_leads", "restore_crm_leads", "export_crm_leads", "view_all_crm_records"]$kb$::jsonb,
  $kb${"web": ["Go to CRM -> Leads (/crm/leads) and click New lead: the title (what they want), the person and company, phone or email, the source and the owner.", "After the first call set the status to Contacted; fill need, budget, timeline and decision maker, and set Qualified.", "Click Convert: choose an existing contact or let it create the customer, and keep Create opportunity on to put the deal in the pipeline.", "If it goes nowhere, click Mark as lost and pick the reason.", "Use Import to bring leads from Excel or CSV (up to 5 000 rows); duplicates by email or phone are skipped.", "Log follow-up after every call, visit or message; the Follow-ups tab shows planned next steps and every contact numbered."], "mobile": ["In the app open Home -> Quick Actions -> CRM and the Leads tab. Use Open, New, Contacted, Qualified, Converted, Lost or All (with counts), Mine for your own, and search by title, code, person, company, phone or email; the list loads as you scroll.", "Tap New lead: what they want, the person and company, phones, email, city, source, and the qualification (need, budget, timeline, decision maker, expected revenue).", "Open a lead and use Mark Contacted / Mark Qualified as it moves, Convert to make the customer (or pick an existing contact) and the deal, or Mark as lost with the reason. A lost lead can be reopened.", "Tap Log follow-up after every call, visit or message; the Follow-ups tab shows the planned next steps and every contact, numbered."]}$kb$::jsonb
),
-- ──────────────────────────────────────────────────────────────
-- 2. OPPORTUNITIES AND PIPELINE (web + mobile)
-- ──────────────────────────────────────────────────────────────
(
  'crm', 'Opportunities and Pipeline', '/crm/opportunities', 'CrmScreen', 'Home -> Quick Actions -> CRM -> Deals', 'both',
  'Deals on a pipeline board (Kanban): each stage has a default win probability and a number of days after which a deal shows as stuck. A deal has a customer (contact) and contact person, owner, expected revenue, probability (its own or the stage''s), expected close date, source and notes. Drag a deal to move it; the Won stage wins it; Mark as lost asks for the reason; a closed deal can be reopened. Column totals show revenue and weighted revenue. Every stage move is on the history with the days spent in the stage. Without view_all_crm_records a person sees only the deals they own or created.',
  $kb$["create_opportunity", "move_opportunity_stage", "mark_opportunity_won", "mark_opportunity_lost", "reopen_opportunity", "view_pipeline_board", "view_list_view", "archive_opportunity", "restore_opportunity", "export_opportunities", "import_opportunities", "log_follow_up", "plan_activity"]$kb$::jsonb,
  $kb$[{"label": "Board / List", "location": "Tabs at the top of the Opportunities page"}, {"label": "New opportunity", "location": "Top-right (create_crm_opportunities)"}, {"label": "Pipeline", "location": "Picker above the board"}, {"label": "Won / Lost / Reopen", "location": "Deal drawer (edit_crm_opportunities)"}, {"label": "Export CSV", "location": "List tab (export_crm_opportunities)"}, {"label": "Import", "location": "Top-right of the Opportunities page (create_crm_opportunities)"}, {"label": "Log follow-up", "location": "Top of the deal drawer and Follow-ups tab (edit_crm_opportunities)"}]$kb$::jsonb,
  $kb$["view_crm_opportunities", "create_crm_opportunities", "edit_crm_opportunities", "delete_crm_opportunities", "restore_crm_opportunities", "export_crm_opportunities", "view_all_crm_records"]$kb$::jsonb,
  $kb${"web": ["Go to CRM -> Opportunities (/crm/opportunities). The Board shows the pipeline; pick another pipeline above it.", "Click New opportunity: name, customer, expected revenue and close date.", "Drag a card to the next stage as the deal moves; drop it on Won when it is won, or open it and click Mark as lost with the reason.", "Use the List tab to filter, sort and export deals as CSV."], "mobile": ["In the app open Home -> Quick Actions -> CRM and the Deals tab. Each deal shows its customer, stage, close date, amount and a colour: green on track, amber needs a next step, red late. Filter Open, Won, Lost, All, Mine, Past close date, No next step or Stuck.", "Tap New deal: the name, the customer (search Contacts), the stage, expected revenue, chance and close date.", "Open a deal to see expected, chance and weighted revenue; tap a stage under Move to stage, Won when it is won, Lost with the reason, or Reopen a closed deal.", "The pipeline board with drag and drop is on the web app."]}$kb$::jsonb
),
-- ──────────────────────────────────────────────────────────────
-- 3. MY ACTIVITIES (web + mobile)
-- ──────────────────────────────────────────────────────────────
(
  'crm', 'My Activities', '/crm/activities', 'CrmScreen', 'Home -> Quick Actions -> CRM -> My day', 'both',
  'Planned calls, meetings, emails, visits and to-dos with a due date and time, for yourself or a colleague, about a lead, a deal or a contact. My Activities shows Overdue, Today and Upcoming in your time zone. Marking one done with the outcome logs it on the lead, deal or contact history. Without view_all_crm_records a person sees only the activities assigned to them, created by them or on their own leads and deals.',
  $kb$["plan_activity", "assign_activity", "complete_activity", "view_overdue_activities", "delete_activity"]$kb$::jsonb,
  $kb$[{"label": "New activity", "location": "Top-right of My Activities, and on each lead, deal and contact (create_crm_activities)"}, {"label": "Overdue / Today / Upcoming / Done", "location": "Tabs on My Activities"}, {"label": "Done", "location": "Check box on each activity (edit_crm_activities)"}]$kb$::jsonb,
  $kb$["view_crm_activities", "create_crm_activities", "edit_crm_activities", "delete_crm_activities", "view_all_crm_records"]$kb$::jsonb,
  $kb${"web": ["Go to CRM -> My Activities (/crm/activities) to see what is overdue, due today and coming up.", "Plan an activity from a lead or deal (Next activity) or with New activity: the type, subject, date and time and who does it.", "When it is done, tick it and write the outcome; it goes on the lead or deal history."], "mobile": ["In the app open Home -> Quick Actions -> CRM; My day shows your activities: All open, Overdue, Today and Upcoming (with counts) and Done.", "Tap Plan for a new call, meeting, email, visit or to-do with its date and time; on a lead or deal use Plan an activity on its Follow-ups tab.", "Tap the tick on an activity to mark it done and write how it went; tap the activity to change or remove it, and the arrow to open its lead or deal."]}$kb$::jsonb
),
-- ──────────────────────────────────────────────────────────────
-- 4. PIPELINE FORECAST (web only)
-- ──────────────────────────────────────────────────────────────
(
  'crm', 'Pipeline Forecast', '/crm/forecast', NULL, NULL, 'web',
  'Revenue forecast view showing weighted pipeline revenue by expected close month, deals past their close date (overdue), and stuck deals (in a stage longer than the stage''s stuck-days threshold). The forecast uses each deal''s probability (or the stage default) and expected revenue to calculate weighted revenue. Bar and line charts show the monthly forecast; a summary row gives the total expected and weighted revenue for the filtered period.',
  $kb$["view_sales_forecast", "filter_by_pipeline", "filter_by_date_range", "filter_by_owner"]$kb$::jsonb,
  $kb$[{"label": "Pipeline picker", "location": "Top of the Forecast page"}, {"label": "Date range", "location": "Filter bar"}, {"label": "Owner filter", "location": "Filter bar"}, {"label": "Overdue deals", "location": "Highlighted section below the chart"}, {"label": "Stuck deals", "location": "Highlighted section below the chart"}]$kb$::jsonb,
  $kb$["view_crm_opportunities"]$kb$::jsonb,
  $kb${"web": ["Go to CRM -> Forecast (/crm/forecast) to see the weighted revenue forecast by month.", "Pick a pipeline and date range; the chart shows expected and weighted revenue per month.", "Review the Overdue deals section for deals past their expected close date, and Stuck deals for those sitting too long in one stage.", "Click a deal to open it in the Opportunities drawer."], "mobile": ["The pipeline forecast with charts is available on the web app. The mobile Deals tab shows overdue and stuck indicators on each deal card."]}$kb$::jsonb
),
-- ──────────────────────────────────────────────────────────────
-- 5. TEAMS, TERRITORIES, TARGETS & COMMISSIONS (web + mobile)
-- ──────────────────────────────────────────────────────────────
(
  'crm', 'CRM Teams', '/crm/teams', 'TeamsScreen', 'Home -> Quick Actions -> CRM -> (menu) -> Teams', 'both',
  'Sales teams, territories, targets and commission rates. Teams group sales reps under a team leader; territories define geographic or account regions assigned to teams; targets set revenue or deal quotas by rep and period (monthly, quarterly, yearly); commission rates define the percentage earned on won deals by team, rep or tier. The Teams tab shows teams with member count and leader; Territories shows the region map; Targets shows quota progress with actual vs target bars; Commissions shows rate tables and earned amounts.',
  $kb$["create_team", "edit_team", "add_team_member", "remove_team_member", "create_territory", "edit_territory", "assign_territory", "create_target", "edit_target", "set_commission_rate", "view_quota_progress"]$kb$::jsonb,
  $kb$[{"label": "New team", "location": "Top-right of the Teams tab (create_crm_teams)"}, {"label": "Edit team", "location": "Team row action menu (edit_crm_teams)"}, {"label": "New territory", "location": "Top-right of the Territories tab (create_crm_teams)"}, {"label": "New target", "location": "Top-right of the Targets tab (create_crm_teams)"}, {"label": "Set commission", "location": "Commissions tab (edit_crm_teams)"}, {"label": "Teams / Territories / Targets / Commissions", "location": "Tabs at the top of the page"}]$kb$::jsonb,
  $kb$["view_crm_teams", "create_crm_teams", "edit_crm_teams", "delete_crm_teams"]$kb$::jsonb,
  $kb${"web": ["Go to CRM -> Teams (/crm/teams) and use the tabs: Teams, Territories, Targets, Commissions.", "Click New team: name, leader, and add members from the user directory.", "In Territories, define regions and assign them to teams.", "In Targets, set revenue or deal-count quotas for a rep or team by period; track progress in the bars.", "In Commissions, set rate percentages for teams or reps; earned commissions are calculated from won deals."], "mobile": ["In the app open Home -> Quick Actions -> CRM, then the menu -> Teams to see the team list.", "Tap a team to view its members, leader and assigned territories.", "Targets and commission management is done in the web app."]}$kb$::jsonb
),
-- ──────────────────────────────────────────────────────────────
-- 6. COMPLAINTS (web + mobile)
-- ──────────────────────────────────────────────────────────────
(
  'crm', 'CRM Complaints', '/crm/complaints', 'ComplaintsScreen', 'Home -> Quick Actions -> CRM -> (menu) -> Complaints', 'both',
  'Service requests and complaints from customers. Each complaint has a customer (contact), subject, description, priority (low, medium, high, urgent), category, assigned owner, and satisfaction rating. Status flow: Open -> In Progress -> Resolved -> Closed; a closed complaint can be Reopened. Resolution notes and resolution date are recorded when resolving. Customer satisfaction is rated (1-5 stars) after closure. The list supports filtering by status, priority and search, with paged loading.',
  $kb$["create_complaint", "assign_complaint", "change_complaint_status", "resolve_complaint", "close_complaint", "reopen_complaint", "rate_satisfaction", "export_complaints"]$kb$::jsonb,
  $kb$[{"label": "New complaint", "location": "Top-right of the Complaints page (create_crm_complaints)"}, {"label": "Status tabs", "location": "Above the list: All, Open, In Progress, Resolved, Closed"}, {"label": "Resolve", "location": "Complaint drawer action (edit_crm_complaints)"}, {"label": "Close", "location": "Complaint drawer action (edit_crm_complaints)"}, {"label": "Reopen", "location": "Complaint drawer on a closed complaint (edit_crm_complaints)"}, {"label": "Rate satisfaction", "location": "After closing, on the complaint detail (edit_crm_complaints)"}, {"label": "Export CSV", "location": "Top-right (export_crm_complaints)"}]$kb$::jsonb,
  $kb$["view_crm_complaints", "create_crm_complaints", "edit_crm_complaints", "delete_crm_complaints", "export_crm_complaints"]$kb$::jsonb,
  $kb${"web": ["Go to CRM -> Complaints (/crm/complaints) and click New complaint: the customer, subject, description, priority and category.", "Assign the complaint to an owner; set In Progress when work begins.", "When resolved, click Resolve and write the resolution notes.", "Click Close after the customer confirms, then rate their satisfaction (1-5 stars).", "Export complaints to CSV for reporting."], "mobile": ["In the app open Home -> Quick Actions -> CRM, then the menu -> Complaints. The list shows all complaints with status badges and priority colours; filter by status, priority or search; the list loads as you scroll.", "Tap the + button to create a new complaint: customer, subject, description, priority and category.", "Open a complaint to view details and use action buttons: Mark In Progress, Resolve (with notes), Close, Reopen, or Rate satisfaction."]}$kb$::jsonb
),
-- ──────────────────────────────────────────────────────────────
-- 7. CRM DASHBOARD (web + mobile)
-- ──────────────────────────────────────────────────────────────
(
  'crm', 'CRM Dashboard', '/crm/dashboard', 'CrmDashboardScreen', 'Home -> Quick Actions -> CRM -> (menu) -> Dashboard', 'both',
  'Executive CRM dashboard with KPI cards: Total Leads, Open Pipeline value, Won This Month revenue, Win Rate percentage, Lead-to-Deal Conversion Rate, and Average Sales Cycle Days. A pipeline funnel visualisation shows the deal count and value at each stage. Sales velocity formula (deals x avg value x win rate / avg cycle) is displayed. Date range filter applies to all metrics. Data refreshes with the global 1-minute interval.',
  $kb$["view_kpi_cards", "filter_by_date_range", "view_funnel_chart", "view_sales_velocity"]$kb$::jsonb,
  $kb$[{"label": "Date range", "location": "Top filter bar of the Dashboard"}, {"label": "KPI cards", "location": "Top row: Total Leads, Open Pipeline, Won This Month, Win Rate, Conversion Rate, Avg Cycle Days"}, {"label": "Pipeline funnel", "location": "Main chart area"}, {"label": "Sales velocity", "location": "Below the funnel chart"}]$kb$::jsonb,
  $kb$["view_crm_reports"]$kb$::jsonb,
  $kb${"web": ["Go to CRM -> Dashboard (/crm/dashboard) for executive KPIs at a glance.", "Review the top cards: Total Leads, Open Pipeline, Won This Month, Win Rate, Conversion Rate and Average Cycle Days.", "The pipeline funnel shows how many deals and how much revenue sit at each stage.", "Use the date range filter to compare periods."], "mobile": ["In the app open Home -> Quick Actions -> CRM, then the menu -> Dashboard. The screen shows KPI cards for Total Leads, Open Pipeline, Won This Month, Win Rate, Conversion Rate and Avg Cycle Days.", "Scroll to see the pipeline funnel and sales velocity."]}$kb$::jsonb
),
-- ──────────────────────────────────────────────────────────────
-- 8. CRM REPORTS (web)
-- ──────────────────────────────────────────────────────────────
(
  'crm', 'CRM Reports', '/crm/reports', NULL, NULL, 'web',
  'Detailed CRM analytics across four tabs: Overview (summary KPIs and trend charts), Lead Analysis (leads by source, by month, by owner, conversion funnel), Deal Analysis (deals by stage, won vs lost with reasons, competitor mentions, revenue by owner), and Rep Performance (table of reps with leads handled, deals won, revenue, win rate, avg cycle days). All tabs support date range filtering and multi-format export (CSV, Excel XML, printable PDF summary, JSON via ReportExportMenu). Company and branch scope filters apply.',
  $kb$["view_overview_report", "view_lead_analysis", "view_deal_analysis", "view_rep_performance", "export_csv", "export_excel", "export_pdf", "filter_by_date_range", "filter_by_company_branch"]$kb$::jsonb,
  $kb$[{"label": "Overview / Lead Analysis / Deal Analysis / Rep Performance", "location": "Tabs at the top of the Reports page"}, {"label": "Date range", "location": "Filter bar on each tab"}, {"label": "Export", "location": "ReportExportMenu top-right of each tab (view_crm_reports)"}]$kb$::jsonb,
  $kb$["view_crm_reports"]$kb$::jsonb,
  $kb${"web": ["Go to CRM -> Reports (/crm/reports) for detailed analytics.", "Use the Overview tab for summary KPIs and trend lines.", "Switch to Lead Analysis to see leads by source, month and owner, plus the conversion funnel.", "Switch to Deal Analysis for won/lost breakdown, lost reasons and revenue by owner.", "Use Rep Performance to compare sales reps by leads, deals, revenue and win rate.", "Export any tab with the Export menu (CSV, Excel, PDF or JSON)."], "mobile": ["Detailed CRM reports with charts and exports are on the web app. The mobile Dashboard screen shows the executive KPI summary."]}$kb$::jsonb
),
-- ──────────────────────────────────────────────────────────────
-- 9. WEB-TO-LEAD FORMS (web only)
-- ──────────────────────────────────────────────────────────────
(
  'crm', 'Web-to-Lead Forms', '/crm/web-forms', NULL, NULL, 'web',
  'Build embeddable web forms that create leads without authentication. Each form has a name, configurable fields (mapped to lead columns), a default lead source, a default owner, and optional campaign tags. Forms support captcha validation and a custom redirect URL or thank-you message after submission. Active forms generate an embed snippet (iframe or script tag) for external websites. Forms can be toggled active/inactive; inactive forms show a "form closed" message.',
  $kb$["create_web_form", "edit_web_form", "toggle_form_active", "copy_embed_code", "preview_form", "delete_web_form"]$kb$::jsonb,
  $kb$[{"label": "New form", "location": "Top-right of the Web Forms page (create_crm_web_forms)"}, {"label": "Edit form", "location": "Form row action menu (edit_crm_web_forms)"}, {"label": "Active / Inactive toggle", "location": "Form row or form editor (edit_crm_web_forms)"}, {"label": "Copy embed code", "location": "Form row action or form editor"}, {"label": "Preview", "location": "Form editor header"}]$kb$::jsonb,
  $kb$["view_crm_web_forms", "create_crm_web_forms", "edit_crm_web_forms", "delete_crm_web_forms"]$kb$::jsonb,
  $kb${"web": ["Go to CRM -> Web Forms (/crm/web-forms) and click New form.", "Name the form, choose which fields to show (name, email, phone, company, message, etc.), map them to lead columns, and set the default source and owner.", "Enable captcha if the form is public; set the thank-you message or redirect URL.", "Save and copy the embed snippet to place it on your website.", "Toggle forms active or inactive; inactive forms show a closed message to visitors."], "mobile": ["Web-to-lead form management is done in the web app."]}$kb$::jsonb
),
-- ──────────────────────────────────────────────────────────────
-- 10. CRM SET-UP (web only)
-- ──────────────────────────────────────────────────────────────
(
  'crm', 'CRM Set-up', '/crm/setup', NULL, NULL, 'web',
  'CRM configuration: Pipelines and their stages (name, order, win probability, days before a deal is stuck, won and lost stages), one default pipeline per company, lead sources and lost reasons. A stage with open deals, the default pipeline and the last won or lost stage of a pipeline cannot be archived. Set-up records with no company are shared across all companies.',
  $kb$["create_pipeline", "edit_pipeline", "delete_pipeline", "create_stage", "edit_pipeline_stages", "reorder_stages", "manage_lead_sources", "manage_lost_reasons"]$kb$::jsonb,
  $kb$[{"label": "Pipelines", "location": "First tab of CRM Set-up (create/edit/delete_crm_setup)"}, {"label": "Add pipeline", "location": "Top-right of the Pipelines tab (create_crm_setup)"}, {"label": "Lead sources", "location": "Second tab of CRM Set-up"}, {"label": "Lost reasons", "location": "Third tab of CRM Set-up"}]$kb$::jsonb,
  $kb$["view_crm_setup", "create_crm_setup", "edit_crm_setup", "delete_crm_setup"]$kb$::jsonb,
  $kb${"web": ["Go to CRM -> Set-up (/crm/setup).", "Add a pipeline (it starts with New, Qualified, Proposal, Negotiation, Won and Lost), rename stages, set their probability and stuck days, and drag them into order.", "Add the lead sources and lost reasons your team uses.", "Set which pipeline is the default for each company."], "mobile": ["CRM set-up is done in the web app."]}$kb$::jsonb
),
-- ──────────────────────────────────────────────────────────────
-- 11. FOLLOW-UPS (web + mobile — cross-cutting on leads and deals)
-- ──────────────────────────────────────────────────────────────
(
  'crm', 'Follow-ups', '/crm/leads', 'CrmScreen', 'Home -> Quick Actions -> CRM -> a lead or deal -> Log follow-up', 'both',
  'Every contact with a lead or deal that already happened: by call, meeting, visit, email, Telegram, WhatsApp or SMS (or a note), whether we contacted them or they contacted us, when (now or backdated up to a year), how long, with whom and the outcome. Contacts are numbered (1st, 2nd, 3rd contact). The next step can be planned in the same form. The Follow-ups tab lists them with the next step on top; the Leads and Opportunities lists show the last contact. A follow-up on a deal also goes on the customer''s history. Ticking a planned call, meeting, email or visit done counts as a contact too.',
  $kb$["log_follow_up", "plan_next_step", "view_follow_ups", "see_last_contact"]$kb$::jsonb,
  $kb$[{"label": "Log follow-up", "location": "Top of the lead or deal drawer, and its Follow-ups tab (edit_crm_leads / edit_crm_opportunities)"}, {"label": "Last contact", "location": "Column in the Leads and Opportunities lists"}]$kb$::jsonb,
  $kb$["edit_crm_leads", "edit_crm_opportunities", "view_crm_leads", "view_crm_opportunities"]$kb$::jsonb,
  $kb${"web": ["Open the lead or deal and click Log follow-up.", "Choose how (call, meeting, visit, email, Telegram, WhatsApp, SMS or note), whether we or they made contact, and when if it was earlier.", "Write the outcome, and optionally plan the next step with its date and time, then Save.", "The Follow-ups tab shows every contact numbered, newest first, with the next step on top."], "mobile": ["Open the lead or deal in the app (Home -> Quick Actions -> CRM) and tap Log follow-up.", "Choose how (call, meeting, visit, email, Telegram, WhatsApp, SMS or note), whether we or they made contact, with whom, how many minutes, and When if it was earlier.", "Write the outcome; keep Plan the next step on to plan the next call or visit with its date, then Log it.", "The Follow-ups tab shows the planned next steps on top and every contact numbered, newest first."]}$kb$::jsonb
),
-- ──────────────────────────────────────────────────────────────
-- 12. IMPORT LEADS AND OPPORTUNITIES (web only)
-- ──────────────────────────────────────────────────────────────
(
  'crm', 'Import Leads and Opportunities', '/crm/leads', NULL, NULL, 'web',
  'Bring leads or deals in from an Excel (.xlsx) or CSV file, up to 5 000 rows at a time. Columns are matched to fields by their names (you can change the match); every row is checked first and the problems are listed by row number; then the good rows are imported. Leads with an email or phone already in the CRM are skipped as duplicates. Sources (and, for deals, customers) the file names can be created during the import. Deals find their customer by TIN, phone or name, their pipeline and stage by name; a deal in the Lost stage needs its lost reason. Each record''s history says it was imported and from which file.',
  $kb$["import_leads", "import_opportunities", "download_import_template", "check_import_file"]$kb$::jsonb,
  $kb$[{"label": "Import", "location": "Top-right of the Leads page and of the Opportunities page"}, {"label": "Download template", "location": "First step of the Import window"}]$kb$::jsonb,
  $kb$["create_crm_leads", "create_crm_opportunities"]$kb$::jsonb,
  $kb${"web": ["Go to CRM -> Leads (or Opportunities) and click Import.", "Download the template or use your own file; choose the .xlsx or .csv file.", "Check that each field shows the right column, and tick Create missing sources (and Create missing customers for deals) if you want them made.", "Click Check: fix the rows listed, or carry on without them, then click Import."], "mobile": ["Importing is done in the web app."]}$kb$::jsonb
),
-- ──────────────────────────────────────────────────────────────
-- MOBILE-ONLY SCREENS
-- ──────────────────────────────────────────────────────────────
-- 13. CRM MAIN SCREEN (mobile hub with tabs)
-- ──────────────────────────────────────────────────────────────
(
  'crm', 'CRM Mobile Hub', '/crm/leads', 'CrmScreen', 'Home -> Quick Actions -> CRM', 'mobile',
  'The main CRM screen in the mobile app with tabs: My Day (activities), Leads, Deals, and a menu for Complaints, Teams and Dashboard. Each tab has status filters, a search bar, and paged loading. The floating action button creates a new lead or deal depending on the active tab. The AppBar shows a bar chart icon for the Dashboard shortcut.',
  $kb$["switch_tab", "create_lead", "create_deal", "search", "filter_by_status", "open_dashboard", "open_complaints", "open_teams"]$kb$::jsonb,
  $kb$[{"label": "Tabs", "location": "Bottom of CRM screen: My Day, Leads, Deals"}, {"label": "FAB (+ button)", "location": "Bottom-right, creates a lead or deal depending on the active tab"}, {"label": "Dashboard icon", "location": "AppBar top-right"}, {"label": "Menu", "location": "AppBar overflow menu: Complaints, Teams"}]$kb$::jsonb,
  $kb$["view_crm_leads", "view_crm_opportunities", "view_crm_activities"]$kb$::jsonb,
  $kb${"mobile": ["In the app open Home -> Quick Actions -> CRM. The screen has tabs: My Day for your activities, Leads for the lead pipeline, and Deals for opportunities.", "Use the search bar and status filter chips to find records; lists load as you scroll.", "Tap the + button to create a new lead (on the Leads tab) or new deal (on the Deals tab).", "Tap the bar chart icon in the AppBar for the Dashboard, or use the overflow menu for Complaints and Teams."]}$kb$::jsonb
),
-- ──────────────────────────────────────────────────────────────
-- 14. LEAD DETAIL SCREEN (mobile)
-- ──────────────────────────────────────────────────────────────
(
  'crm', 'Lead Detail Mobile', '/crm/leads', 'LeadDetailScreen', 'Home -> Quick Actions -> CRM -> Leads -> tap a lead', 'mobile',
  'Full lead detail on mobile: header with status badge, title, person, company, phone, email, city, source, owner, qualification scores and expected revenue. Action buttons for status changes (Mark Contacted, Mark Qualified, Convert, Mark as Lost, Reopen). Follow-ups tab shows planned next steps and contact history numbered. Activity tab shows planned and completed activities.',
  $kb$["view_lead_detail", "change_lead_status", "convert_lead", "mark_lead_lost", "reopen_lead", "log_follow_up", "plan_activity", "call_lead", "email_lead"]$kb$::jsonb,
  $kb$[{"label": "Status actions", "location": "Action bar below the header: Mark Contacted, Mark Qualified, Convert, Mark as Lost"}, {"label": "Log follow-up", "location": "Follow-ups tab action button"}, {"label": "Call / Email", "location": "Quick action icons in the header next to phone and email"}, {"label": "Tabs", "location": "Details, Follow-ups, Activities"}]$kb$::jsonb,
  $kb$["view_crm_leads", "edit_crm_leads"]$kb$::jsonb,
  $kb${"mobile": ["Tap a lead in the Leads tab to open the detail screen. The header shows status, title, person, company and contact info.", "Use the action bar to move the lead through statuses: Mark Contacted, Mark Qualified, Convert (creates a contact and deal), or Mark as Lost with a reason.", "Switch to the Follow-ups tab to see contact history and tap Log follow-up to record a call, meeting or visit.", "Tap the phone or email icons to call or email the lead directly from the app."]}$kb$::jsonb
),
-- ──────────────────────────────────────────────────────────────
-- 15. LEAD FORM SCREEN (mobile)
-- ──────────────────────────────────────────────────────────────
(
  'crm', 'Lead Form Mobile', '/crm/leads', 'LeadFormScreen', 'Home -> Quick Actions -> CRM -> Leads -> + (FAB)', 'mobile',
  'Create or edit a lead on mobile. Fields: title (what they want), person name, company name, phone numbers, email, city, source (picker from lead sources), owner (user picker), and qualification section: need, budget, timeline, decision maker (toggle switches) and expected revenue. Company and branch are set from the active scope. Validation requires at least a title.',
  $kb$["create_lead", "edit_lead", "pick_source", "pick_owner", "set_qualification"]$kb$::jsonb,
  $kb$[{"label": "Save", "location": "Top-right of the form screen"}, {"label": "Source picker", "location": "Source field (opens bottom sheet)"}, {"label": "Owner picker", "location": "Owner field (opens user search)"}]$kb$::jsonb,
  $kb$["create_crm_leads", "edit_crm_leads"]$kb$::jsonb,
  $kb${"mobile": ["Tap the + button on the Leads tab, or Edit on a lead detail, to open the form.", "Enter the title (required), person name, company, phone, email and city.", "Pick the source from the list and assign an owner.", "In the Qualification section, toggle need, budget, timeline and decision maker, and enter the expected revenue.", "Tap Save to create or update the lead."]}$kb$::jsonb
),
-- ──────────────────────────────────────────────────────────────
-- 16. DEAL DETAIL SCREEN (mobile)
-- ──────────────────────────────────────────────────────────────
(
  'crm', 'Deal Detail Mobile', '/crm/opportunities', 'DealDetailScreen', 'Home -> Quick Actions -> CRM -> Deals -> tap a deal', 'mobile',
  'Full deal detail on mobile: header with stage badge and colour indicator (green on track, amber needs next step, red late), customer, contact person, owner, expected revenue, probability, weighted revenue, expected close date and source. Move to stage section shows all pipeline stages as tappable chips. Action buttons for Won, Lost (with reason) and Reopen. Follow-ups tab shows contact history. Activities tab shows planned and completed activities.',
  $kb$["view_deal_detail", "move_deal_stage", "mark_deal_won", "mark_deal_lost", "reopen_deal", "log_follow_up", "plan_activity", "call_customer", "email_customer"]$kb$::jsonb,
  $kb$[{"label": "Move to stage", "location": "Stage chips below the header"}, {"label": "Won / Lost / Reopen", "location": "Action buttons below the stage chips"}, {"label": "Log follow-up", "location": "Follow-ups tab action button"}, {"label": "Call / Email", "location": "Quick action icons next to customer phone and email"}, {"label": "Tabs", "location": "Details, Follow-ups, Activities"}]$kb$::jsonb,
  $kb$["view_crm_opportunities", "edit_crm_opportunities"]$kb$::jsonb,
  $kb${"mobile": ["Tap a deal in the Deals tab to open the detail screen. The header shows the stage, customer, revenue and close date with a colour indicator.", "Tap a stage chip under Move to stage to advance the deal. Tap Won when it is closed-won, or Lost with a reason.", "Switch to the Follow-ups tab for the contact history; tap Log follow-up to record an interaction.", "Tap the phone or email icons to contact the customer directly."]}$kb$::jsonb
),
-- ──────────────────────────────────────────────────────────────
-- 17. DEAL FORM SCREEN (mobile)
-- ──────────────────────────────────────────────────────────────
(
  'crm', 'Deal Form Mobile', '/crm/opportunities', 'DealFormScreen', 'Home -> Quick Actions -> CRM -> Deals -> + (FAB)', 'mobile',
  'Create or edit a deal on mobile. Fields: name, customer (contact search picker), contact person, pipeline (picker), stage (picker filtered by pipeline), expected revenue, probability (percentage), expected close date (date picker with dual calendar), source and notes. Company and branch are set from the active scope. Validation requires at least a name and customer.',
  $kb$["create_deal", "edit_deal", "pick_customer", "pick_pipeline", "pick_stage", "set_close_date"]$kb$::jsonb,
  $kb$[{"label": "Save", "location": "Top-right of the form screen"}, {"label": "Customer picker", "location": "Customer field (opens contact search bottom sheet)"}, {"label": "Pipeline picker", "location": "Pipeline field (opens bottom sheet)"}, {"label": "Stage picker", "location": "Stage field, filtered by selected pipeline"}, {"label": "Close date", "location": "Date picker with dual calendar"}]$kb$::jsonb,
  $kb$["create_crm_opportunities", "edit_crm_opportunities"]$kb$::jsonb,
  $kb${"mobile": ["Tap the + button on the Deals tab, or Edit on a deal detail, to open the form.", "Enter the deal name (required) and search for the customer contact (required).", "Pick the pipeline and stage; set the expected revenue, probability and close date.", "Tap Save to create or update the deal."]}$kb$::jsonb
),
-- ──────────────────────────────────────────────────────────────
-- 18. COMPLAINTS SCREEN (mobile)
-- ──────────────────────────────────────────────────────────────
(
  'crm', 'Complaints Mobile', '/crm/complaints', 'ComplaintsScreen', 'Home -> Quick Actions -> CRM -> (menu) -> Complaints', 'mobile',
  'Full complaints list on mobile with status filter chips (All, Open, In Progress, Resolved, Closed), priority colour badges, search by subject or customer, and paged loading. Tap a complaint to open the detail bottom sheet with status actions (Mark In Progress, Resolve with notes, Close, Reopen) and satisfaction rating. The FAB creates a new complaint.',
  $kb$["view_complaints_list", "filter_by_status", "search_complaints", "create_complaint", "resolve_complaint", "close_complaint", "reopen_complaint", "rate_satisfaction"]$kb$::jsonb,
  $kb$[{"label": "Status filter chips", "location": "Top of the list: All, Open, In Progress, Resolved, Closed"}, {"label": "Search", "location": "Search bar at the top"}, {"label": "FAB (+ button)", "location": "Bottom-right, creates a new complaint"}, {"label": "Action buttons", "location": "Detail bottom sheet: Mark In Progress, Resolve, Close, Reopen, Rate"}]$kb$::jsonb,
  $kb$["view_crm_complaints", "create_crm_complaints", "edit_crm_complaints"]$kb$::jsonb,
  $kb${"mobile": ["In the app open Home -> Quick Actions -> CRM, then the overflow menu -> Complaints.", "Use the status filter chips and search bar to find complaints; the list loads as you scroll.", "Tap the + button to create a new complaint: pick the customer, enter subject, description, priority and category.", "Tap a complaint to open the detail sheet and use the action buttons to progress its status or rate satisfaction."]}$kb$::jsonb
),
-- ──────────────────────────────────────────────────────────────
-- 19. TEAMS SCREEN (mobile)
-- ──────────────────────────────────────────────────────────────
(
  'crm', 'Teams Mobile', '/crm/teams', 'TeamsScreen', 'Home -> Quick Actions -> CRM -> (menu) -> Teams', 'mobile',
  'Team list overview on mobile showing team name, leader, member count and assigned territory. Tap a team to see its members and their roles. Territory and target management is done in the web app.',
  $kb$["view_teams_list", "view_team_detail", "view_team_members"]$kb$::jsonb,
  $kb$[{"label": "Team cards", "location": "Scrollable list showing team name, leader and member count"}, {"label": "Tap team", "location": "Opens team detail with member list"}]$kb$::jsonb,
  $kb$["view_crm_teams"]$kb$::jsonb,
  $kb${"mobile": ["In the app open Home -> Quick Actions -> CRM, then the overflow menu -> Teams.", "Browse the team list showing each team''s name, leader and member count.", "Tap a team to see its members and their roles. Territory assignments, targets and commissions are managed in the web app."]}$kb$::jsonb
),
-- ──────────────────────────────────────────────────────────────
-- 20. CRM DASHBOARD SCREEN (mobile)
-- ──────────────────────────────────────────────────────────────
(
  'crm', 'CRM Dashboard Mobile', '/crm/dashboard', 'CrmDashboardScreen', 'Home -> Quick Actions -> CRM -> bar chart icon in AppBar', 'mobile',
  'Mobile KPI dashboard showing the same executive metrics as the web: Total Leads, Open Pipeline value, Won This Month revenue, Win Rate, Conversion Rate and Average Cycle Days as cards. Scrollable layout optimised for phone screens. Tap a card for context (e.g. tapping Open Pipeline navigates to the Deals tab). Data refreshes with the global interval.',
  $kb$["view_kpi_cards", "navigate_to_deals", "navigate_to_leads"]$kb$::jsonb,
  $kb$[{"label": "KPI cards", "location": "Scrollable column: Total Leads, Open Pipeline, Won This Month, Win Rate, Conversion Rate, Avg Cycle Days"}, {"label": "Tap card", "location": "Navigates to the relevant tab (Leads or Deals)"}]$kb$::jsonb,
  $kb$["view_crm_reports"]$kb$::jsonb,
  $kb${"mobile": ["In the app open Home -> Quick Actions -> CRM, then tap the bar chart icon in the AppBar.", "The Dashboard shows KPI cards: Total Leads, Open Pipeline, Won This Month, Win Rate, Conversion Rate and Avg Cycle Days.", "Tap a card to jump to the relevant list (e.g. Open Pipeline goes to the Deals tab)."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path,
  mobile_screen_name = EXCLUDED.mobile_screen_name,
  mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform,
  page_purpose = EXCLUDED.page_purpose,
  available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations,
  required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions,
  updated_at = CURRENT_TIMESTAMP;
