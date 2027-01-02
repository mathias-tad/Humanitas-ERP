-- ==============================================================================
-- Migration: 20270103000962_ai_knowledge_mrp_s38.sql
-- AI Knowledge Base entries for Manufacturing §38 completion features.
-- All jsonb columns use $kb$...::jsonb. Idempotent via ON CONFLICT DO NOTHING.
-- ==============================================================================

-- 1. Lab Tests & Specifications
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path,
  platform, page_purpose, available_actions, button_locations,
  required_permissions, step_by_step_instructions
) VALUES (
  'manufacturing', 'Lab Tests & Specifications', '/manufacturing/lab',
  'LabTestsScreen', 'Manufacturing > Lab Tests', 'both',
  'Manage laboratory test methods, product specifications, stability studies and retained samples for LIMS-lite quality control.',
  $kb$["view_lab_test_methods", "create_lab_test_methods", "edit_lab_test_methods", "delete_lab_test_methods", "view_lab_specifications", "create_lab_specifications", "edit_lab_specifications", "delete_lab_specifications", "view_stability_studies", "create_stability_studies", "edit_stability_studies", "view_retained_samples", "create_retained_samples", "edit_retained_samples", "delete_retained_samples"]$kb$::jsonb,
  $kb$[
    {"label": "New Test Method", "location": "Top-right of Test Methods tab"},
    {"label": "New Specification", "location": "Top-right of Specifications tab"},
    {"label": "New Study", "location": "Top-right of Stability Studies tab"},
    {"label": "New Sample", "location": "Top-right of Retained Samples tab"},
    {"label": "Edit / Delete", "location": "Icons on each row"}
  ]$kb$::jsonb,
  $kb$["view_lab_test_methods"]$kb$::jsonb,
  $kb${
    "web": [
      "Go to Manufacturing > Lab Tests.",
      "Use tabs to switch between Test Methods, Specifications, Stability Studies and Retained Samples.",
      "Click + New to create records in the active tab.",
      "Click a row to edit. Use search and filters to narrow results."
    ],
    "mobile": [
      "Open Manufacturing module, tap Lab Tests.",
      "Swipe between tabs.",
      "Tap + FAB to add a new record.",
      "Long-press a row to edit."
    ]
  }$kb$::jsonb
) ON CONFLICT DO NOTHING;

-- 2. IoT Devices
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path,
  platform, page_purpose, available_actions, button_locations,
  required_permissions, step_by_step_instructions
) VALUES (
  'manufacturing', 'IoT Devices', '/manufacturing/iot',
  'IotDevicesScreen', 'Manufacturing > IoT Devices', 'both',
  'Monitor IoT/PLC devices connected to work centers. View real-time readings, manage alert rules and acknowledge/resolve alerts.',
  $kb$["view_iot_devices", "create_iot_devices", "edit_iot_devices", "delete_iot_devices", "view_iot_readings", "create_iot_readings", "view_iot_alerts", "edit_iot_alerts", "view_iot_alert_rules", "create_iot_alert_rules", "edit_iot_alert_rules", "delete_iot_alert_rules"]$kb$::jsonb,
  $kb$[
    {"label": "New Device", "location": "Top-right of Devices tab"},
    {"label": "Acknowledge / Resolve", "location": "Icons on alert rows"},
    {"label": "New Alert Rule", "location": "Top-right of Alert Rules tab"}
  ]$kb$::jsonb,
  $kb$["view_iot_devices"]$kb$::jsonb,
  $kb${
    "web": [
      "Go to Manufacturing > IoT Devices.",
      "Devices tab shows all connected devices with status.",
      "Click a device to see readings.",
      "Alerts tab shows triggered alerts with severity. Click Acknowledge or Resolve.",
      "Alert Rules tab lets you set thresholds."
    ],
    "mobile": [
      "Open Manufacturing > IoT Devices.",
      "Tap a device for readings.",
      "Alerts tab shows active alerts with severity chips."
    ]
  }$kb$::jsonb
) ON CONFLICT DO NOTHING;

-- 3. Energy Management
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path,
  platform, page_purpose, available_actions, button_locations,
  required_permissions, step_by_step_instructions
) VALUES (
  'manufacturing', 'Energy Management', '/manufacturing/energy',
  'EnergyScreen', 'Manufacturing > Energy', 'both',
  'Track energy and utility consumption (electricity, water, steam, fuel) per work center. Allocate costs and log generator usage.',
  $kb$["view_energy_meters", "create_energy_meters", "edit_energy_meters", "delete_energy_meters", "view_energy_readings", "create_energy_readings", "view_energy_allocations", "create_energy_allocations", "edit_energy_allocations", "delete_energy_allocations", "view_generator_logs", "create_generator_logs"]$kb$::jsonb,
  $kb$[
    {"label": "New Meter", "location": "Top-right of Meters tab"},
    {"label": "Add Reading", "location": "On meter row"},
    {"label": "New Allocation", "location": "Top-right of Allocations tab"},
    {"label": "New Generator Log", "location": "Top-right of Generator Logs tab"}
  ]$kb$::jsonb,
  $kb$["view_energy_meters"]$kb$::jsonb,
  $kb${
    "web": [
      "Go to Manufacturing > Energy.",
      "Meters tab shows all energy meters with type and work center.",
      "Add readings to track consumption.",
      "Allocations tab distributes costs to work centers.",
      "Generator Logs tracks backup power.",
      "Reports tab shows cost per unit and summary."
    ],
    "mobile": [
      "Open Manufacturing > Energy.",
      "Meters tab with type icons. Tap + to add meter or reading.",
      "Generator Logs tab for fuel tracking."
    ]
  }$kb$::jsonb
) ON CONFLICT DO NOTHING;

-- 4. EFDA Compliance
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path,
  platform, page_purpose, available_actions, button_locations,
  required_permissions, step_by_step_instructions
) VALUES (
  'manufacturing', 'EFDA Compliance', '/manufacturing/compliance',
  'ComplianceScreen', 'Manufacturing > Compliance', 'both',
  'Manage GMP/GDP/GSP compliance records required by EFDA for food, drug and cosmetic manufacturing. Electronic batch records, cleaning/line-clearance logs, environmental monitoring, equipment calibration, product registration and deviation/CAPA tracking.',
  $kb$["view_batch_records", "create_batch_records", "edit_batch_records", "delete_batch_records", "view_cleaning_logs", "create_cleaning_logs", "view_environmental_readings", "create_environmental_readings", "view_calibration_records", "create_calibration_records", "edit_calibration_records", "view_product_registrations", "create_product_registrations", "edit_product_registrations", "view_deviation_logs", "create_deviation_logs", "edit_deviation_logs"]$kb$::jsonb,
  $kb$[
    {"label": "New Record", "location": "Top-right per tab"},
    {"label": "Approve", "location": "Action button on batch record rows"},
    {"label": "Verify", "location": "Action button on cleaning log rows"},
    {"label": "Resolve", "location": "Action button on deviation rows"}
  ]$kb$::jsonb,
  $kb$["view_batch_records"]$kb$::jsonb,
  $kb${
    "web": [
      "Go to Manufacturing > Compliance.",
      "Tabs: Batch Records, Cleaning Logs, Environmental, Calibration, Product Registration, Deviations.",
      "Each tab has its own list with create and status management.",
      "Batch records go through draft > in_review > approved flow.",
      "Deviations track root cause and corrective action."
    ],
    "mobile": [
      "Open Manufacturing > Compliance.",
      "Tabs with status chips.",
      "FAB to create.",
      "Long-press for actions."
    ]
  }$kb$::jsonb
) ON CONFLICT DO NOTHING;

-- 5. Ethiopian Standards
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path,
  platform, page_purpose, available_actions, button_locations,
  required_permissions, step_by_step_instructions
) VALUES (
  'manufacturing', 'Ethiopian Standards', '/manufacturing/standards',
  'StandardsScreen', 'Manufacturing > Standards', 'both',
  'Track IES (Institute of Ethiopian Standards) product standard references (ES numbers), Ethiopian Standards mark authorizations, ECAE conformity certificates, metrology records traceable to Ethiopian Metrology Institute, and accredited lab results.',
  $kb$["view_product_standards", "create_product_standards", "edit_product_standards", "delete_product_standards", "view_es_marks", "create_es_marks", "edit_es_marks", "view_conformity_certificates", "create_conformity_certificates", "edit_conformity_certificates", "view_metrology_records", "create_metrology_records", "view_accredited_lab_results", "create_accredited_lab_results"]$kb$::jsonb,
  $kb$[
    {"label": "New Standard", "location": "Top-right per tab"},
    {"label": "Edit", "location": "Icons on rows"},
    {"label": "Status badges", "location": "Show active/expired"}
  ]$kb$::jsonb,
  $kb$["view_product_standards"]$kb$::jsonb,
  $kb${
    "web": [
      "Go to Manufacturing > Standards.",
      "Tabs: Product Standards (ES numbers), ES Marks, Conformity Certificates, Metrology, Lab Results.",
      "Each tracks Ethiopian regulatory compliance.",
      "Certificates show expiry warnings."
    ],
    "mobile": [
      "Open Manufacturing > Standards.",
      "Tabs with expiry warnings.",
      "FAB to add records."
    ]
  }$kb$::jsonb
) ON CONFLICT DO NOTHING;

-- 6. Trade & Customs
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path,
  platform, page_purpose, available_actions, button_locations,
  required_permissions, step_by_step_instructions
) VALUES (
  'manufacturing', 'Trade & Customs', '/manufacturing/trade',
  'TradeScreen', 'Manufacturing > Trade', 'both',
  'Manage import raw materials (LC/forex allocations, customs declarations) and export production (duty drawbacks, export permits, buyer compliance, coffee traceability with ECX grades and EU deforestation regulation). Landed costs use Purchasing module.',
  $kb$["view_lc_allocations", "create_lc_allocations", "edit_lc_allocations", "delete_lc_allocations", "view_customs_declarations", "create_customs_declarations", "edit_customs_declarations", "delete_customs_declarations", "view_export_permits", "create_export_permits", "edit_export_permits", "delete_export_permits", "view_duty_drawbacks", "create_duty_drawbacks", "edit_duty_drawbacks", "view_buyer_compliance", "create_buyer_compliance", "edit_buyer_compliance", "view_coffee_traceability", "create_coffee_traceability"]$kb$::jsonb,
  $kb$[
    {"label": "New Record", "location": "Top-right per tab"},
    {"label": "Edit", "location": "Icons on rows"},
    {"label": "Status badges", "location": "Show pending/cleared/approved"}
  ]$kb$::jsonb,
  $kb$["view_lc_allocations"]$kb$::jsonb,
  $kb${
    "web": [
      "Go to Manufacturing > Trade.",
      "Tabs: LC Allocations, Customs, Duty Drawbacks, Export Permits, Buyer Compliance, Coffee Traceability.",
      "Import tab manages forex and customs.",
      "Export tab tracks permits and duty recovery.",
      "Coffee tab includes ECX grades and EU DDR compliance.",
      "For landed costs, use Purchasing > Landed Costs."
    ],
    "mobile": [
      "Open Manufacturing > Trade.",
      "Tabs for imports and exports.",
      "FAB to create records."
    ]
  }$kb$::jsonb
) ON CONFLICT DO NOTHING;

-- 7. Industrial Parks
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path,
  platform, page_purpose, available_actions, button_locations,
  required_permissions, step_by_step_instructions
) VALUES (
  'manufacturing', 'Industrial Parks', '/manufacturing/parks',
  'IndustrialParksScreen', 'Manufacturing > Industrial Parks', 'both',
  'Manage industrial park tenant registrations, periodic reports (production, employment, utility, environmental, export) and effluent/environmental monitoring logs for park compliance.',
  $kb$["view_park_registrations", "create_park_registrations", "edit_park_registrations", "delete_park_registrations", "view_park_reports", "create_park_reports", "edit_park_reports", "submit_park_reports", "view_effluent_logs", "create_effluent_logs"]$kb$::jsonb,
  $kb$[
    {"label": "New Registration", "location": "Top-right of Registrations tab"},
    {"label": "New Report", "location": "Top-right of Reports tab"},
    {"label": "Submit", "location": "Action button on report rows"},
    {"label": "New Effluent Log", "location": "Top-right of Effluent Logs tab"}
  ]$kb$::jsonb,
  $kb$["view_park_registrations"]$kb$::jsonb,
  $kb${
    "web": [
      "Go to Manufacturing > Industrial Parks.",
      "Tabs: Registrations, Reports, Effluent Logs.",
      "Register your park tenancy.",
      "Create periodic reports and submit them.",
      "Log effluent measurements."
    ],
    "mobile": [
      "Open Manufacturing > Industrial Parks.",
      "Three tabs. FAB to create.",
      "Submit action on report cards."
    ]
  }$kb$::jsonb
) ON CONFLICT DO NOTHING;

-- 8. AI Manufacturing
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path,
  platform, page_purpose, available_actions, button_locations,
  required_permissions, step_by_step_instructions
) VALUES (
  'manufacturing', 'AI Manufacturing', '/manufacturing/ai',
  'AiManufacturingScreen', 'Manufacturing > AI', 'both',
  'AI-powered production planning suggestions (schedule, capacity analysis, material forecasts) and quality assistant (anomaly detection on measurements, CAPA drafting, SOP Q&A from Knowledge Vault). Currently stores run records; AI analysis not yet connected.',
  $kb$["view_ai_planning", "create_ai_planning", "view_ai_quality", "create_ai_quality"]$kb$::jsonb,
  $kb$[
    {"label": "New Planning Run", "location": "Top-right of Planning Runs tab"},
    {"label": "New Quality Analysis", "location": "Top-right of Quality Analyses tab"}
  ]$kb$::jsonb,
  $kb$["view_ai_planning"]$kb$::jsonb,
  $kb${
    "web": [
      "Go to Manufacturing > AI.",
      "Planning Runs tab: request a new run specifying horizon and constraints, view results with schedule suggestions.",
      "Quality Analyses tab: request anomaly detection or CAPA draft, view AI-generated recommendations.",
      "Note: AI analysis engine is not yet connected; runs are stored but not processed."
    ],
    "mobile": [
      "Open Manufacturing > AI.",
      "Two tabs: Planner and Quality.",
      "FAB to request new run.",
      "Tap a run to see results."
    ]
  }$kb$::jsonb
) ON CONFLICT DO NOTHING;

-- 9. Excise Stamps
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path,
  platform, page_purpose, available_actions, button_locations,
  required_permissions, step_by_step_instructions
) VALUES (
  'manufacturing', 'Excise Stamps', '/manufacturing/excise-stamps',
  'ExciseStampsScreen', 'Manufacturing > Excise Stamps', 'both',
  'Manage excise tax stamps and markings. Create stamp batches, apply stamps to products during production or delivery, void damaged or unused stamps.',
  $kb$["view_excise_stamps", "create_excise_stamps", "edit_excise_stamps", "void_excise_stamps"]$kb$::jsonb,
  $kb$[
    {"label": "New Stamp", "location": "Top-right of list"},
    {"label": "Apply", "location": "Action button on stamp row"},
    {"label": "Void", "location": "Action button on stamp row"},
    {"label": "Status filter", "location": "Filter bar (available / applied / void)"}
  ]$kb$::jsonb,
  $kb$["view_excise_stamps"]$kb$::jsonb,
  $kb${
    "web": [
      "Go to Manufacturing > Excise Stamps.",
      "List shows all stamps with status. Filter by status.",
      "Click + New to create stamps.",
      "Click Apply to link a stamp to a product or delivery.",
      "Click Void to mark a stamp as void with a reason."
    ],
    "mobile": [
      "Open Manufacturing > Excise Stamps.",
      "Status filter chips.",
      "FAB to create.",
      "Tap stamp for apply/void actions."
    ]
  }$kb$::jsonb
) ON CONFLICT DO NOTHING;

-- 10. Sector Templates
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path,
  platform, page_purpose, available_actions, button_locations,
  required_permissions, step_by_step_instructions
) VALUES (
  'manufacturing', 'Sector Templates', '/manufacturing/sector-templates',
  'SectorTemplatesScreen', 'Manufacturing > Sector Templates', 'both',
  'Browse and apply industry sector templates (flour/feed, edible oil, beverages, dairy, coffee/tea, pharma, textile, tannery, cement, plastics, furniture) with preconfigured work center types, quality parameters and regulatory requirements.',
  $kb$["view_sector_templates"]$kb$::jsonb,
  $kb$[
    {"label": "Apply", "location": "Action button on each template card"},
    {"label": "View Details", "location": "Click/tap template card"}
  ]$kb$::jsonb,
  $kb$["view_sector_templates"]$kb$::jsonb,
  $kb${
    "web": [
      "Go to Manufacturing > Sector Templates.",
      "Browse available templates organized by industry.",
      "Each card shows the sector name, description and key parameters.",
      "Click Apply to configure your manufacturing module for that sector."
    ],
    "mobile": [
      "Open Manufacturing > Sector Templates.",
      "Grid of template cards.",
      "Tap for details.",
      "Apply button sets up your manufacturing configuration."
    ]
  }$kb$::jsonb
) ON CONFLICT DO NOTHING;
