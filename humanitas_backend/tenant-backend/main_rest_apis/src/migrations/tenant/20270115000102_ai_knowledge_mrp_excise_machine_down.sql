-- ==============================================================================
-- Migration: 20270103000970_ai_knowledge_mrp_excise_machine_down.sql
-- AI knowledge base (AGENTS.md rule 20): excise tax on production and
-- machine-down alert flow. Idempotent.
-- ==============================================================================

-- Update Manufacturing Orders knowledge to mention excise
UPDATE ai_knowledge_entries
   SET step_by_step_instructions = jsonb_set(
         step_by_step_instructions,
         '{web}',
         (step_by_step_instructions->'web') || $kb$"When you produce an excisable product (one with an excise rate set on the product or its category, per Proclamation 1186/2020), the excise tax is computed automatically: quantity x unit cost x rate / 100. The excise amount appears on the production order summary and on each produce line. If the Accounting module is subscribed and excise liability/expense accounts are configured in Manufacturing Settings, a journal entry is posted."$kb$::jsonb
       ),
       available_actions = (
         SELECT jsonb_agg(v) FROM (
           SELECT DISTINCT v FROM (
             SELECT jsonb_array_elements(available_actions) AS v
             UNION ALL
             SELECT '"view_manufacturing_orders"'::jsonb
           ) sub
         ) sub2
       ),
       updated_at = CURRENT_TIMESTAMP
 WHERE module_key = 'manufacturing' AND feature_name = 'Manufacturing Orders';

-- Update or insert Equipment knowledge to mention machine-down reporting
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, page_purpose,
  available_actions, button_locations, required_permissions,
  step_by_step_instructions, platform
) VALUES (
  'manufacturing',
  'Equipment Management',
  '/manufacturing/equipment',
  'View, create and manage production equipment. Report machine breakdowns to trigger maintenance alerts.',
  $kb$["view_equipment", "create_equipment", "edit_equipment", "delete_equipment", "report_equipment_down"]$kb$::jsonb,
  $kb$[
    {"label": "New equipment", "location": "Top-right of Equipment list"},
    {"label": "Edit", "location": "Equipment detail header"},
    {"label": "Report Down", "location": "Equipment detail header or list row action, shown when status is operational (requires report_equipment_down permission)"}
  ]$kb$::jsonb,
  $kb$["view_equipment", "report_equipment_down"]$kb$::jsonb,
  $kb${
    "web": [
      "Go to Manufacturing -> Equipment to see all equipment with status, work center, criticality and category.",
      "Click New equipment to register a machine: name, code, category, work center, criticality (low / medium / high / critical) and status.",
      "To report a machine breakdown, click Report Down on an operational piece of equipment. Enter a description of the problem and choose the priority (low / medium / high / critical, default high). The system sets the equipment status to broken, creates a corrective maintenance request, and notifies the assigned maintenance contact by in-app notification and SMS.",
      "The maintenance contact is set on the work center (edit the work center to assign one).",
      "Equipment that is already broken or in maintenance cannot be reported down again."
    ],
    "mobile": [
      "Open Manufacturing -> Equipment to see the list.",
      "Tap + to add new equipment.",
      "Tap an equipment item to view its detail. If it is operational and you have the report_equipment_down permission, tap Report Down.",
      "Enter a description and priority, then submit. The maintenance contact is notified."
    ]
  }$kb$::jsonb,
  'both'
) ON CONFLICT DO NOTHING;

-- Ensure the knowledge entry for Manufacturing Settings mentions excise accounts
UPDATE ai_knowledge_entries
   SET step_by_step_instructions = jsonb_set(
         step_by_step_instructions,
         '{web}',
         (step_by_step_instructions->'web') || $kb$"In the Accounts section, set the Excise Liability Account and Excise Expense Account. When excisable products are produced, these accounts receive the journal entries for the computed excise tax."$kb$::jsonb
       ),
       updated_at = CURRENT_TIMESTAMP
 WHERE module_key = 'manufacturing' AND feature_name = 'Manufacturing Settings';
