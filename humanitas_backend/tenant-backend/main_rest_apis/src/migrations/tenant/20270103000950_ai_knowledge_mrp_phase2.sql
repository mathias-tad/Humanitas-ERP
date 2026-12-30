-- ==============================================================================
-- Migration: 20270103000950_ai_knowledge_mrp_phase2.sql
-- AI knowledge base (AGENTS.md rule 20): Manufacturing Phase 2 features —
-- subcontracting, quality advanced, maintenance, PLM, Ethiopia, enhanced reports.
-- Idempotent: ON CONFLICT updates.
-- ==============================================================================

INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
-- Subcontracting
(
  'manufacturing',
  'Subcontracting Orders',
  '/manufacturing/subcontracting',
  'SubcontractingScreen',
  'Manufacturing > Subcontracting',
  'both',
  'Manage subcontracting orders: send components to external vendors, track partial deliveries and receive finished goods. Orders follow draft > sent > partial > done lifecycle with cancellation support.',
  $kb$["search_orders", "filter_by_state", "create_order", "send_order", "receive_goods", "cancel_order"]$kb$::jsonb,
  $kb$[{"label": "New Order", "location": "Top-right of the page header (create_subcontracting_orders)"}, {"label": "Send", "location": "Row action on draft orders"}, {"label": "Receive", "location": "Row action on sent/partial orders"}, {"label": "Cancel", "location": "Row action on draft/sent orders"}]$kb$::jsonb,
  $kb$["view_subcontracting_orders", "create_subcontracting_orders", "edit_subcontracting_orders"]$kb$::jsonb,
  $kb${"web": ["Go to Manufacturing > Subcontracting (/manufacturing/subcontracting).", "Click New Order, fill in partner, product, BoM, quantity and unit cost, then save.", "Click Send on a draft order to dispatch components to the vendor.", "When goods arrive, click Receive and enter the received quantity.", "Partial deliveries are tracked; order moves to done when fully received."], "mobile": ["Open Manufacturing > Subcontracting from the module menu.", "Tap + to create a new subcontracting order.", "Use the action buttons to send, receive or cancel orders."]}$kb$::jsonb
),
-- Non-Conformances
(
  'manufacturing',
  'Non-Conformances',
  '/manufacturing/quality-advanced/non-conformances',
  'NonConformancesScreen',
  'Manufacturing > Quality > Non-Conformances',
  'both',
  'Track non-conformance reports (NCRs) for material, process, product or supplier issues. Each NC has severity (critical/major/minor/observation) and follows open > investigating > resolved > closed workflow with disposition and root-cause analysis.',
  $kb$["search_ncs", "filter_by_state", "filter_by_severity", "create_nc", "edit_nc", "close_nc"]$kb$::jsonb,
  $kb$[{"label": "New NC", "location": "Top-right of the page header (create_non_conformances)"}, {"label": "Edit", "location": "Click any row to open edit dialog"}]$kb$::jsonb,
  $kb$["view_non_conformances", "create_non_conformances", "edit_non_conformances", "close_non_conformances"]$kb$::jsonb,
  $kb${"web": ["Go to Manufacturing > Quality > Non-Conformances (/manufacturing/quality-advanced/non-conformances).", "Click New NC, select type, severity, affected product and describe the issue.", "Click a row to edit: update state, add disposition, root cause and corrective action.", "Close NCs when resolution is verified."], "mobile": ["Open Manufacturing > Quality > Non-Conformances.", "Tap + to report a new non-conformance.", "Tap a row to view/edit details and update the state."]}$kb$::jsonb
),
-- CAPA
(
  'manufacturing',
  'CAPA (Corrective & Preventive Actions)',
  '/manufacturing/quality-advanced/capa',
  'CapaScreen',
  'Manufacturing > Quality > CAPA',
  'both',
  'Manage corrective and preventive actions linked to non-conformances. CAPAs follow open > in_progress > implemented > verified > closed workflow with due dates and verification.',
  $kb$["search_capas", "filter_by_state", "filter_by_type", "create_capa", "edit_capa", "verify_capa", "close_capa"]$kb$::jsonb,
  $kb$[{"label": "New CAPA", "location": "Top-right of the page header (create_capa)"}, {"label": "Edit", "location": "Click any row to open edit dialog"}]$kb$::jsonb,
  $kb$["view_capa", "create_capa", "edit_capa", "verify_capa", "close_capa"]$kb$::jsonb,
  $kb${"web": ["Go to Manufacturing > Quality > CAPA (/manufacturing/quality-advanced/capa).", "Click New CAPA, select type (corrective/preventive), priority, description and optionally link an NC.", "Click a row to edit: update state, add action plan, set due date.", "Verify implementation and close when complete."], "mobile": ["Open Manufacturing > Quality > CAPA.", "Tap + to create a new CAPA.", "Tap a row to edit and progress through the workflow."]}$kb$::jsonb
),
-- AQL / SPC / Batch Genealogy
(
  'manufacturing',
  'Quality Advanced (AQL, SPC, Batch Genealogy)',
  '/manufacturing/quality-advanced',
  'QualityAdvancedScreen',
  'Manufacturing > Quality > AQL/SPC/Genealogy',
  'both',
  'Advanced quality tools: AQL sampling plans for incoming/in-process/final inspection, SPC measurement recording with control limits and Cpk, and batch genealogy linking raw lots to finished products with trace/recall capability.',
  $kb$["create_aql_plan", "edit_aql_plan", "delete_aql_plan", "record_spc_measurement", "view_spc_stats", "create_genealogy_link", "trace_lot"]$kb$::jsonb,
  $kb$[{"label": "New AQL Plan", "location": "AQL Plans tab, top-right"}, {"label": "Record Measurement", "location": "SPC tab, top-right"}, {"label": "Link Lots", "location": "Batch Genealogy tab, top-right"}, {"label": "Trace", "location": "Batch Genealogy tab, trace section"}]$kb$::jsonb,
  $kb$["view_aql_plans", "create_aql_plans", "edit_aql_plans", "delete_aql_plans", "view_spc_measurements", "create_spc_measurements", "view_batch_genealogy", "create_batch_genealogy"]$kb$::jsonb,
  $kb${"web": ["Go to Manufacturing > Quality > AQL/SPC/Genealogy (/manufacturing/quality-advanced).", "AQL Plans tab: create sampling plans with inspection level, AQL value and accept/reject numbers.", "SPC tab: record measurements against control points; view mean, stddev, UCL/LCL and Cpk statistics.", "Batch Genealogy tab: link parent and child lots (split/merge/transform); use Trace to follow a lot through production."], "mobile": ["Open Manufacturing > Quality > AQL/SPC/Genealogy.", "Switch between tabs for AQL Plans, SPC and Batch Genealogy.", "Tap + on each tab to create/record entries."]}$kb$::jsonb
),
-- Equipment
(
  'manufacturing',
  'Equipment',
  '/manufacturing/equipment',
  'EquipmentScreen',
  'Manufacturing > Maintenance > Equipment',
  'both',
  'Equipment registry for plant maintenance: machines, tools and vehicles with serial numbers, manufacturers, purchase dates, work center assignment and spare parts tracking. Equipment status: active, inactive or under_maintenance.',
  $kb$["search_equipment", "filter_by_status", "create_equipment", "edit_equipment", "delete_equipment", "add_spare_part", "remove_spare_part"]$kb$::jsonb,
  $kb$[{"label": "New Equipment", "location": "Top-right of the page header (create_equipment)"}, {"label": "Add Spare Part", "location": "Equipment detail dialog, spare parts section"}, {"label": "Delete", "location": "Equipment detail dialog footer"}]$kb$::jsonb,
  $kb$["view_equipment", "create_equipment", "edit_equipment", "delete_equipment"]$kb$::jsonb,
  $kb${"web": ["Go to Manufacturing > Maintenance > Equipment (/manufacturing/equipment).", "Click New Equipment, fill in name, code, type, serial number, manufacturer and work center.", "Click a row to view details and manage spare parts (name, part number, quantity, min stock, supplier).", "Delete equipment only when it has no active maintenance requests."], "mobile": ["Open Manufacturing > Maintenance > Equipment.", "Tap + to register new equipment.", "Tap a row to view details and spare parts."]}$kb$::jsonb
),
-- Maintenance Requests
(
  'manufacturing',
  'Maintenance Requests',
  '/manufacturing/maintenance',
  'MaintenanceRequestsScreen',
  'Manufacturing > Maintenance > Requests',
  'both',
  'Corrective, preventive and predictive maintenance requests for equipment. Requests follow draft > requested > in_progress > done lifecycle with priority (low/normal/high/urgent), scheduling and duration tracking.',
  $kb$["search_requests", "filter_by_type", "filter_by_state", "filter_by_priority", "create_request", "edit_request"]$kb$::jsonb,
  $kb$[{"label": "New Request", "location": "Top-right of the page header (create_maintenance_requests)"}, {"label": "Edit", "location": "Click any row to open edit dialog"}]$kb$::jsonb,
  $kb$["view_maintenance_requests", "create_maintenance_requests", "edit_maintenance_requests"]$kb$::jsonb,
  $kb${"web": ["Go to Manufacturing > Maintenance > Requests (/manufacturing/maintenance).", "Click New Request, select equipment, request type, priority and describe the issue.", "Click a row to edit: update state, add notes, record duration.", "Filter by type (corrective/preventive/predictive), state or priority."], "mobile": ["Open Manufacturing > Maintenance > Requests.", "Tap + to create a maintenance request from the shop floor.", "Tap a row to update status and record work done."]}$kb$::jsonb
),
-- Preventive Schedules
(
  'manufacturing',
  'Preventive Maintenance Schedules',
  '/manufacturing/preventive-schedules',
  'PreventiveSchedulesScreen',
  'Manufacturing > Maintenance > Preventive Schedules',
  'both',
  'Calendar-based preventive maintenance schedules for equipment. Set frequency in days, track last performed date, see next due date. Toggle between all schedules and those currently due.',
  $kb$["create_schedule", "edit_schedule", "delete_schedule", "view_due_schedules"]$kb$::jsonb,
  $kb$[{"label": "New Schedule", "location": "Top-right of the page header (create_preventive_schedules)"}, {"label": "Due Now tab", "location": "Tab at the top of the page"}]$kb$::jsonb,
  $kb$["view_preventive_schedules", "create_preventive_schedules", "edit_preventive_schedules", "delete_preventive_schedules"]$kb$::jsonb,
  $kb${"web": ["Go to Manufacturing > Maintenance > Preventive Schedules (/manufacturing/preventive-schedules).", "Click New Schedule, select equipment, set name and frequency in days.", "Switch to Due Now tab to see overdue schedules.", "Edit a schedule to update last performed date after maintenance is done."], "mobile": ["Open Manufacturing > Maintenance > Preventive Schedules.", "Toggle between All and Due Now tabs.", "Tap + to create a new schedule."]}$kb$::jsonb
),
-- OEE Dashboard
(
  'manufacturing',
  'OEE Dashboard',
  '/manufacturing/oee',
  'OeeDashboardScreen',
  'Manufacturing > Maintenance > OEE',
  'both',
  'Overall Equipment Effectiveness tracking: record availability, performance and quality rate per equipment per shift. OEE = (availability x performance x quality) / 10000. Color-coded: green >= 85%, yellow 60-84%, red < 60%.',
  $kb$["record_oee_snapshot", "view_oee_history", "view_oee_trend"]$kb$::jsonb,
  $kb$[{"label": "Record OEE", "location": "Top section of the page (create_oee_snapshots)"}, {"label": "OEE History", "location": "Table below the record form"}]$kb$::jsonb,
  $kb$["view_oee_snapshots", "create_oee_snapshots"]$kb$::jsonb,
  $kb${"web": ["Go to Manufacturing > Maintenance > OEE (/manufacturing/oee).", "Fill in equipment, shift date, availability %, performance % and quality rate %.", "OEE is calculated automatically. Click Record to save the snapshot.", "View history below with color-coded OEE values."], "mobile": ["Open Manufacturing > Maintenance > OEE.", "Fill in the OEE form at the top and tap Record.", "Scroll down to see the OEE history table."]}$kb$::jsonb
),
-- ECOs
(
  'manufacturing',
  'Engineering Change Orders (ECOs)',
  '/manufacturing/ecos',
  'EcoScreen',
  'Manufacturing > Engineering > ECOs',
  'both',
  'Engineering Change Orders for managing BoM and routing changes. ECOs follow draft > in_review > approved > in_progress > done workflow with priority levels. Each ECO has change lines describing what to add, remove or modify.',
  $kb$["search_ecos", "filter_by_state", "create_eco", "edit_eco", "approve_eco", "add_eco_line"]$kb$::jsonb,
  $kb$[{"label": "New ECO", "location": "Top-right of the page header (create_ecos)"}, {"label": "Approve/Reject", "location": "ECO detail dialog (approve_ecos)"}, {"label": "Add Change Line", "location": "ECO detail dialog, lines section"}]$kb$::jsonb,
  $kb$["view_ecos", "create_ecos", "edit_ecos", "approve_ecos", "apply_ecos"]$kb$::jsonb,
  $kb${"web": ["Go to Manufacturing > Engineering > ECOs (/manufacturing/ecos).", "Click New ECO, enter title, description, BoM reference and priority.", "Click a row to view details and add change lines (what to add/remove/modify).", "Submit for review, then approve or reject. Apply approved ECOs to update the BoM."], "mobile": ["Open Manufacturing > Engineering > ECOs.", "Tap + to create a new ECO.", "Tap a row to view details and manage the approval workflow."]}$kb$::jsonb
),
-- BoM Versions
(
  'manufacturing',
  'BoM Versions',
  '/manufacturing/bom-versions',
  'BomVersionsScreen',
  'Manufacturing > Engineering > BoM Versions',
  'both',
  'Immutable snapshots of Bills of Materials. Each version captures the BoM and all its lines as JSONB at the time of creation. Versions are auto-numbered per BoM. States: active or archived.',
  $kb$["search_versions", "filter_by_state", "create_version", "edit_version"]$kb$::jsonb,
  $kb$[{"label": "New Version", "location": "Top-right of the page header (create_bom_versions)"}, {"label": "View Snapshot", "location": "Click a row to see the version detail with snapshot data"}]$kb$::jsonb,
  $kb$["view_bom_versions", "create_bom_versions", "edit_bom_versions"]$kb$::jsonb,
  $kb${"web": ["Go to Manufacturing > Engineering > BoM Versions (/manufacturing/bom-versions).", "Click New Version, select a BoM and optionally add notes. The version number is auto-assigned.", "Click a row to view the immutable snapshot of the BoM at that point in time.", "Archive old versions that are no longer relevant."], "mobile": ["Open Manufacturing > Engineering > BoM Versions.", "Tap + to snapshot the current state of a BoM.", "Tap a row to view the version details."]}$kb$::jsonb
),
-- Process Recipes
(
  'manufacturing',
  'Process Recipes',
  '/manufacturing/process-recipes',
  'ProcessRecipesScreen',
  'Manufacturing > Engineering > Process Recipes',
  'both',
  'Process recipes define manufacturing parameters per BoM and work center: cycle time, and key-value parameters (temperature, pressure, speed, etc.) with units and min/max limits for quality control.',
  $kb$["search_recipes", "create_recipe", "edit_recipe", "delete_recipe", "add_parameter", "edit_parameter", "delete_parameter"]$kb$::jsonb,
  $kb$[{"label": "New Recipe", "location": "Top-right of the page header (create_process_recipes)"}, {"label": "Add Parameter", "location": "Recipe detail dialog, parameters section"}, {"label": "Delete", "location": "Recipe detail dialog footer"}]$kb$::jsonb,
  $kb$["view_process_recipes", "create_process_recipes", "edit_process_recipes", "delete_process_recipes"]$kb$::jsonb,
  $kb${"web": ["Go to Manufacturing > Engineering > Process Recipes (/manufacturing/process-recipes).", "Click New Recipe, select BoM and work center, set cycle time and add a description.", "Click a row to manage parameters: add key-value pairs with units and min/max limits.", "Delete recipes that are no longer needed."], "mobile": ["Open Manufacturing > Engineering > Process Recipes.", "Tap + to create a new recipe.", "Tap a row to view and manage process parameters."]}$kb$::jsonb
),
-- Production Certificates
(
  'manufacturing',
  'Production Certificates',
  '/manufacturing/certificates',
  'ProductionCertificatesScreen',
  'Manufacturing > Ethiopia > Certificates',
  'both',
  'Production certificates for Ethiopian regulatory compliance. Link certificates to manufacturing orders with batch numbers, production and expiry dates, and inspector details. Certificates follow draft > issued > revoked lifecycle.',
  $kb$["search_certificates", "filter_by_status", "create_certificate", "edit_certificate"]$kb$::jsonb,
  $kb$[{"label": "New Certificate", "location": "Top-right of the page header (create_production_certificates)"}, {"label": "Issue/Revoke", "location": "Row actions for state transitions"}]$kb$::jsonb,
  $kb$["view_production_certificates", "create_production_certificates", "edit_production_certificates"]$kb$::jsonb,
  $kb${"web": ["Go to Manufacturing > Ethiopia > Certificates (/manufacturing/certificates).", "Click New Certificate, select MO, enter batch number, production/expiry dates and inspector.", "Issue a draft certificate to make it official.", "Revoke an issued certificate if problems are found."], "mobile": ["Open Manufacturing > Ethiopia > Certificates.", "Tap + to create a new production certificate.", "Use action buttons to issue or revoke certificates."]}$kb$::jsonb
),
-- Label Templates
(
  'manufacturing',
  'Label Templates',
  '/manufacturing/label-templates',
  'LabelTemplatesScreen',
  'Manufacturing > Ethiopia > Label Templates',
  'both',
  'Bilingual label templates (English and Amharic) for products, batches, shipping and warnings. Define label dimensions in mm and content in both languages for Ethiopian market compliance.',
  $kb$["search_templates", "filter_by_type", "create_template", "edit_template", "delete_template"]$kb$::jsonb,
  $kb$[{"label": "New Template", "location": "Top-right of the page header (create_mfg_label_templates)"}, {"label": "Delete", "location": "Row action (delete_mfg_label_templates)"}]$kb$::jsonb,
  $kb$["view_mfg_label_templates", "create_mfg_label_templates", "edit_mfg_label_templates", "delete_mfg_label_templates"]$kb$::jsonb,
  $kb${"web": ["Go to Manufacturing > Ethiopia > Label Templates (/manufacturing/label-templates).", "Click New Template, choose type, enter name and content in English and Amharic.", "Set label dimensions (width x height in mm).", "Filter by type: product, batch, shipping or warning."], "mobile": ["Open Manufacturing > Ethiopia > Label Templates.", "Tap + to create a new bilingual label template.", "Tap a row to edit content and dimensions."]}$kb$::jsonb
),
-- Local Units
(
  'manufacturing',
  'Local Units',
  '/manufacturing/local-units',
  'LocalUnitsScreen',
  'Manufacturing > Ethiopia > Local Units',
  'both',
  'Ethiopian local unit conversions: map local measurement names (and their Amharic equivalents) to international units with conversion factors. Used for production planning with local measurements.',
  $kb$["search_units", "create_unit", "edit_unit", "delete_unit"]$kb$::jsonb,
  $kb$[{"label": "New Unit", "location": "Top-right of the page header (create_local_units)"}, {"label": "Delete", "location": "Row action (delete_local_units)"}]$kb$::jsonb,
  $kb$["view_local_units", "create_local_units", "edit_local_units", "delete_local_units"]$kb$::jsonb,
  $kb${"web": ["Go to Manufacturing > Ethiopia > Local Units (/manufacturing/local-units).", "Click New Unit, enter local name, Amharic name, international unit and conversion factor.", "Example: Kuntal = 100 kg, so conversion factor is 100.", "Edit or delete units as needed."], "mobile": ["Open Manufacturing > Ethiopia > Local Units.", "Tap + to add a new local unit mapping.", "Tap a row to edit the conversion factor."]}$kb$::jsonb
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

-- Update existing Manufacturing Reports entry with new tabs
UPDATE ai_knowledge_entries
   SET page_purpose = 'Manufacturing reports dashboard with production vs plan, yield/scrap analysis, cost variance, WIP valuation, plus Quality Analytics (NC by type/severity, CAPA stats), Maintenance Analytics (MTTR by equipment, overdue preventive) and OEE Trend (daily snapshots, average by equipment).',
       available_actions = $kb$["view_production_reports", "view_quality_reports", "view_maintenance_reports", "view_oee_trend", "export_csv", "export_excel", "export_pdf"]$kb$::jsonb,
       step_by_step_instructions = jsonb_set(
         step_by_step_instructions,
         '{web}',
         $kb$["Go to Manufacturing > Reports (/manufacturing/reports).", "The Production tab shows production vs plan, yield and scrap analysis.", "Switch to Quality Analytics to see NC counts by type/severity/state and CAPA statistics.", "Switch to Maintenance Analytics to see requests by type/state, MTTR by equipment and overdue preventive count.", "Switch to OEE Trend to see daily OEE snapshots and average OEE by equipment.", "Use the export menu to download data as CSV, Excel or PDF."]$kb$::jsonb
       ),
       updated_at = CURRENT_TIMESTAMP
 WHERE module_key = 'manufacturing' AND feature_name = 'Manufacturing Reports';
