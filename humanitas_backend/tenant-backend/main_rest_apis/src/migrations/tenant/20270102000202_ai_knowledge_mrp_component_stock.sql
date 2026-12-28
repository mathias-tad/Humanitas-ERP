-- ==============================================================================
-- Migration: 20270102000202_ai_knowledge_mrp_component_stock.sql
-- AI knowledge base (AGENTS.md rule 20): where production takes components from, and what
-- "Not enough components" means; per-order locations. Products is in the Inventory menu. Idempotent.
-- ==============================================================================

UPDATE ai_knowledge_entries
   SET step_by_step_instructions = jsonb_set(step_by_step_instructions, '{components_stock}',
         $kb$["Each order can have its own Components location and Finished products location (on the order form, web and mobile). Left empty, the defaults apply. Inventory putaway rules still send each finished product to its own shelf.", "Produce takes the components from the order's Components location: the one chosen on the order, else the Default source location in Manufacturing -> Settings, else the stock location of the order's warehouse (the branch's warehouse first, else the company's first warehouse).", "Stock on any shelf or bin inside that location counts, from any lot, oldest first.", "If a component is short, Produce stops and names it, for example: Not enough components in WH/Stock to produce 5: Leg needs 20, 12 available. Nothing is moved.", "To fix it: receive the components (Purchasing -> To Receive, or Inventory -> Transfers -> New receipt), or move them into that warehouse with an internal transfer, or choose the Components location on the order (or the Default source location in Manufacturing Settings) where they are. Inventory Settings -> Allow negative stock lets production go below zero instead.", "Check what is on hand in Inventory -> Stock Overview, or open the component from Inventory -> Products."]$kb$::jsonb),
       updated_at = CURRENT_TIMESTAMP
 WHERE module_key = 'manufacturing' AND feature_name = 'Manufacturing Orders';
