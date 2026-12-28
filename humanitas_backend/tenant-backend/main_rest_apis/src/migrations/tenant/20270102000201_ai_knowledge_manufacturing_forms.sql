-- ==============================================================================
-- Migration: 20270102000201_ai_knowledge_manufacturing_forms.sql
-- AI knowledge base (AGENTS.md rule 20): Manufacturing orders and BoMs now have their own
-- New/Edit forms on web and mobile; work orders are planned when an order is confirmed;
-- Mark as done needs the full quantity produced (no backorders yet); quality checks are
-- recorded from Quality Control. Idempotent.
-- ==============================================================================

UPDATE ai_knowledge_entries
   SET available_actions = $kb$["view_manufacturing_orders", "create_manufacturing_orders", "edit_manufacturing_orders", "confirm_manufacturing_orders", "start_manufacturing_orders", "produce_manufacturing_orders", "cancel_manufacturing_orders"]$kb$::jsonb,
       button_locations = $kb$[{"label": "New order", "location": "Top-right of Manufacturing Orders"}, {"label": "Save", "location": "Top-right of the order form (Ctrl+S)"}, {"label": "Edit", "location": "Order header, while the order is a draft"}, {"label": "Confirm", "location": "Order header"}, {"label": "Start production", "location": "Order header"}, {"label": "Produce", "location": "Order header"}, {"label": "Mark as done", "location": "Order header, once the full quantity is produced"}, {"label": "Cancel", "location": "Order header, until something is produced"}]$kb$::jsonb,
       step_by_step_instructions = $kb${"web": ["Go to Manufacturing -> Manufacturing Orders and click New order.", "Choose the product; its current Bill of Materials is filled in (change it if the product has several). Enter the quantity, the scheduled date, a deadline and the priority if needed, then Save. The new order opens as a draft named MO00001, MO00002 and so on.", "While it is a draft, Edit changes the quantity, dates, priority, source document and notes; the components to consume follow the new quantity.", "Click Confirm: the components are listed and a work order is planned for each operation of the BoM.", "Click Start production, then Produce and enter the quantity made; components leave stock and the finished product enters it. Produce again for each batch.", "On the Work Orders tab, Start, Pause and Done each operation.", "When the full quantity is produced, click Mark as done. Producing less and closing the rest as a backorder is not available yet.", "Cancel is possible until something has been produced."], "mobile": ["Open Manufacturing -> Orders and tap +.", "Tap Product to search and choose it; the current Bill of Materials is chosen for you. Enter the quantity, pick the scheduled date and deadline (both calendars), the priority, then Create; the new order opens.", "Tap Confirm, then Start, then Produce and enter the quantity made.", "Tap Mark Done once the full quantity is produced."]}$kb$::jsonb,
       updated_at = CURRENT_TIMESTAMP
 WHERE module_key = 'manufacturing' AND feature_name = 'Manufacturing Orders';

UPDATE ai_knowledge_entries
   SET button_locations = $kb$[{"label": "New BoM", "location": "Top-right of Bills of Materials, or New BoM on a product's Bills of Materials tab"}, {"label": "Edit", "location": "BoM header"}, {"label": "Add a component", "location": "Components tab of the BoM form"}, {"label": "Add an operation", "location": "Operations tab of the BoM form"}, {"label": "Add a by-product", "location": "By-products tab of the BoM form"}]$kb$::jsonb,
       step_by_step_instructions = jsonb_set(step_by_step_instructions, '{web}',
         $kb$["Go to Manufacturing -> Bills of Materials and click New BoM (or open a product and use New BoM on its Bills of Materials tab).", "Choose the product, the quantity the BoM makes and an optional reference; pick the type: Manufacture this product, Kit, Phantom or Subcontracting.", "On Components, Add a component for each material with its quantity and expected scrap %. A product cannot be a component of itself.", "On Operations, Add an operation with its work center and minutes per cycle (and per unit if it grows with quantity); orders from this BoM get one work order per operation.", "On By-products, add what the process also yields.", "Save. The BoM page shows the cost: components at cost price plus operations at the work center's cost per hour, in total and per unit."]$kb$::jsonb),
       updated_at = CURRENT_TIMESTAMP
 WHERE module_key = 'manufacturing' AND feature_name = 'Bills of Materials';

UPDATE ai_knowledge_entries
   SET button_locations = $kb$[{"label": "Record a check", "location": "Quality Checks tab (shortcut R)"}, {"label": "New control point", "location": "Control Points tab (shortcut N)"}]$kb$::jsonb,
       step_by_step_instructions = jsonb_set(step_by_step_instructions, '{web}',
         $kb$["Go to Manufacturing -> Quality Control.", "On Control Points, click New control point: name it, choose the product and work center it applies to (or leave them for all), the type (Pass / fail, Measure, Photo, Instruction), and for Measure the minimum, maximum and unit. Blocking stops the order when the check fails.", "On Quality Checks, click Record a check: choose the control point and the manufacturing order, enter the measured value for a Measure check, pick Passed, Failed or Warning, and save.", "Filter the checks by result; each row shows the order, the product, the type and who checked it."]$kb$::jsonb),
       updated_at = CURRENT_TIMESTAMP
 WHERE module_key = 'manufacturing' AND feature_name = 'Quality Control';

UPDATE ai_knowledge_entries
   SET page_purpose = 'Manufacturing Settings control defaults per company: reserve materials on confirmation, plan work orders from the BoM operations when an order is confirmed, allow producing more than planned, the default source and destination locations, and the order numbering (prefix and next number).',
       updated_at = CURRENT_TIMESTAMP
 WHERE module_key = 'manufacturing' AND feature_name = 'Manufacturing Settings';
