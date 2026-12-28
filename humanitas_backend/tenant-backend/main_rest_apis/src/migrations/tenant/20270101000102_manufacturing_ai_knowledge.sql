-- ==============================================================================
-- Migration: 20270101000102_manufacturing_ai_knowledge.sql
-- AI knowledge base entries for Manufacturing (AGENTS.md rule 20). Idempotent.
-- ==============================================================================

INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
-- Manufacturing Overview
(
  'manufacturing', 'Manufacturing Overview', '/manufacturing', 'ManufacturingOrdersScreen', 'Manufacturing', 'both',
  'The Manufacturing (MRP) module overview shows production KPIs: orders in progress, today''s production, yield rate, and pending quality checks. Quick links to create a new Manufacturing Order or run MRP planning.',
  $kb$["view_manufacturing_orders", "create_manufacturing_orders", "run_mrp"]$kb$::jsonb,
  $kb$[{"label": "New Manufacturing Order", "location": "Top-right header"}, {"label": "Run MRP", "location": "Top-right header"}]$kb$::jsonb,
  $kb$["view_manufacturing_orders"]$kb$::jsonb,
  $kb${"web": ["Go to Manufacturing (the factory icon in the app launcher or dock).", "The overview shows production KPIs and recent orders.", "Click New Manufacturing Order to create one, or Run MRP to plan production."], "mobile": ["Tap Manufacturing in the app launcher.", "The overview shows production KPIs.", "Tap the + button to create a manufacturing order."]}$kb$::jsonb
),
-- Manufacturing Orders
(
  'manufacturing', 'Manufacturing Orders', '/manufacturing/orders', 'ManufacturingOrdersScreen', 'Manufacturing -> Orders', 'both',
  'Manufacturing Orders (MOs) track the production of finished goods from raw materials using a Bill of Materials. Lifecycle: Draft -> Confirmed -> In Progress -> Done. Each MO lists components to consume and products to produce. Work orders track individual operations at work centers.',
  $kb$["view_manufacturing_orders", "create_manufacturing_orders", "confirm_manufacturing_orders", "produce_manufacturing_orders", "cancel_manufacturing_orders"]$kb$::jsonb,
  $kb$[{"label": "New", "location": "Top-right header"}, {"label": "Confirm", "location": "Order detail"}, {"label": "Start Production", "location": "Order detail"}, {"label": "Produce", "location": "Order detail"}, {"label": "Mark as Done", "location": "Order detail"}, {"label": "Cancel", "location": "Order detail actions menu"}]$kb$::jsonb,
  $kb$["view_manufacturing_orders"]$kb$::jsonb,
  $kb${"web": ["Go to Manufacturing -> Manufacturing Orders.", "Click New to create an order: pick the product, BoM and quantity.", "Click Confirm to reserve materials.", "Click Start Production to begin (creates work orders if the BoM has operations).", "On the Produce tab, record each batch of output.", "When all quantity is produced, click Mark as Done."], "mobile": ["Go to Manufacturing -> Orders.", "Tap + to create an order.", "Tap Confirm, then Start Production.", "On the Produce tab, record output with the barcode scanner for lot/serial.", "Tap Mark as Done when finished."]}$kb$::jsonb
),
-- Bills of Materials
(
  'manufacturing', 'Bills of Materials', '/manufacturing/boms', 'BomsScreen', 'Manufacturing -> BoMs', 'both',
  'A Bill of Materials (BoM) defines the components, quantities and operations needed to manufacture a product. Types: Normal (standard production), Kit (auto-explode on sales/delivery), Phantom (sub-assembly consumed transparently). Each BoM can have operations (routing) assigned to work centers with time estimates.',
  $kb$["view_boms", "create_boms", "edit_boms", "delete_boms", "export_boms"]$kb$::jsonb,
  $kb$[{"label": "New", "location": "Top-right header"}, {"label": "Edit", "location": "BoM detail"}, {"label": "Export", "location": "Top-right menu"}]$kb$::jsonb,
  $kb$["view_boms"]$kb$::jsonb,
  $kb${"web": ["Go to Manufacturing -> Bills of Materials.", "Click New: pick the product, set the BoM type and quantity.", "Add component lines with products and quantities.", "Optionally add operations (routing) with work centers and time estimates.", "Save the BoM."], "mobile": ["Go to Manufacturing -> BoMs.", "Tap + to create: pick product, type, quantity.", "Add components and operations.", "Save."]}$kb$::jsonb
),
-- Work Centers
(
  'manufacturing', 'Work Centers', '/manufacturing/work-centers', 'WorkCentersScreen', 'Manufacturing -> Work Centers', 'both',
  'Work Centers represent machines or workstations where manufacturing operations are performed. Each has capacity, efficiency percentage, hourly cost rate, setup and cleanup times. Used in BoM operations/routing and work order scheduling.',
  $kb$["view_work_centers", "create_work_centers", "edit_work_centers", "delete_work_centers"]$kb$::jsonb,
  $kb$[{"label": "New", "location": "Top-right header"}, {"label": "Edit", "location": "Work center detail"}]$kb$::jsonb,
  $kb$["view_work_centers"]$kb$::jsonb,
  $kb${"web": ["Go to Manufacturing -> Work Centers.", "Click New: enter name, capacity, efficiency, cost per hour, setup and cleanup times.", "Save."], "mobile": ["Go to Manufacturing -> Work Centers.", "Tap + to create a work center.", "Fill in details and save."]}$kb$::jsonb
),
-- Work Orders (Shop Floor)
(
  'manufacturing', 'Work Orders (Shop Floor)', '/manufacturing/work-orders', 'WorkOrdersScreen', 'Manufacturing -> Work Orders', 'both',
  'Work Orders track individual operations from a Manufacturing Order''s routing. Shop floor operators start, pause and finish each work order at their work center. Time is logged automatically. Quality checks may be required before finishing.',
  $kb$["view_work_orders", "start_work_orders", "pause_work_orders", "finish_work_orders"]$kb$::jsonb,
  $kb$[{"label": "Start", "location": "Work order card"}, {"label": "Pause", "location": "Work order card"}, {"label": "Finish", "location": "Work order card"}]$kb$::jsonb,
  $kb$["view_work_orders"]$kb$::jsonb,
  $kb${"web": ["Go to Manufacturing -> Work Orders.", "The shop floor view shows work orders grouped by state: Pending, Ready, In Progress, Done.", "Click Start on a work order to begin timing.", "Click Pause to take a break.", "Click Finish when the operation is complete (quality checks must pass first if blocking)."], "mobile": ["Go to Manufacturing -> Work Orders.", "Tap Start to begin an operation.", "Scan barcodes for components if needed.", "Tap Finish when done."]}$kb$::jsonb
),
-- Quality Control
(
  'manufacturing', 'Quality Control', '/manufacturing/quality', 'QualityChecksScreen', 'Manufacturing -> Quality', 'both',
  'Quality Control Points define what to check during production (pass/fail, measurement with tolerances, photo, or instruction). Quality Checks are created for each Manufacturing Order or Work Order according to the control points. Blocking checks must pass before the work order can be finished.',
  $kb$["view_quality_checks", "create_quality_checks", "edit_quality_checks", "view_quality_control_points", "create_quality_control_points"]$kb$::jsonb,
  $kb$[{"label": "Record Check", "location": "Quality check row"}, {"label": "New Control Point", "location": "Control Points tab header"}]$kb$::jsonb,
  $kb$["view_quality_checks"]$kb$::jsonb,
  $kb${"web": ["Go to Manufacturing -> Quality.", "The Checks tab shows pending and completed quality checks.", "Click a check to record pass/fail or enter a measurement.", "The Control Points tab lets you define what to check and where."], "mobile": ["Go to Manufacturing -> Quality.", "Tap a pending check to record the result.", "Use the camera for photo checks."]}$kb$::jsonb
),
-- Scrap
(
  'manufacturing', 'Scrap Orders', '/manufacturing/scrap', NULL, NULL, 'web',
  'Scrap Orders record materials or products that are discarded during production. Each scrap order names the product, quantity, reason and the scrap location. Scrap creates a stock move to the scrap location.',
  $kb$["scrap_manufacturing_orders"]$kb$::jsonb,
  $kb$[{"label": "Record Scrap", "location": "Manufacturing Order detail or Scrap page header"}]$kb$::jsonb,
  $kb$["scrap_manufacturing_orders"]$kb$::jsonb,
  $kb${"web": ["Go to Manufacturing -> Scrap.", "Click Record Scrap: pick the product, quantity, reason, and optionally the manufacturing order.", "Confirm to move the quantity to the scrap location."]}$kb$::jsonb
),
-- Manufacturing Reports
(
  'manufacturing', 'Manufacturing Reports', '/manufacturing/reports', 'ManufacturingReportsScreen', 'Manufacturing -> Reports', 'both',
  'Manufacturing Reports show production vs plan, yield and scrap rates, cost variance per product, work center utilization (OEE), and work-in-progress valuation. Export to CSV, Excel or PDF.',
  $kb$["view_manufacturing_reports", "export_manufacturing_reports"]$kb$::jsonb,
  $kb$[{"label": "Export", "location": "Top-right menu"}]$kb$::jsonb,
  $kb$["view_manufacturing_reports"]$kb$::jsonb,
  $kb${"web": ["Go to Manufacturing -> Reports.", "Choose a report: Production, Yield, Cost Variance, OEE, or WIP Valuation.", "Filter by date range, product or work center.", "Click Export for CSV, Excel or PDF."], "mobile": ["Go to Manufacturing -> Reports.", "Choose a report and filter.", "Tap Export."]}$kb$::jsonb
),
-- Manufacturing Settings
(
  'manufacturing', 'Manufacturing Settings', '/manufacturing/settings', NULL, NULL, 'web',
  'Manufacturing Settings control defaults: auto-reserve materials on confirmation, auto-create work orders from BoM operations, default source and destination locations, and MO numbering prefix and sequence.',
  $kb$["view_manufacturing_settings", "edit_manufacturing_settings"]$kb$::jsonb,
  $kb$[{"label": "Save", "location": "Settings form footer"}]$kb$::jsonb,
  $kb$["view_manufacturing_settings"]$kb$::jsonb,
  $kb${"web": ["Go to Manufacturing -> Settings.", "Configure auto-reserve, auto-work-orders, default locations and MO numbering.", "Click Save."]}$kb$::jsonb
)
ON CONFLICT DO NOTHING;
