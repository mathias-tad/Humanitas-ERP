-- ==============================================================================
-- AI knowledge (rule 20): alternative requests for quotation and comparing them. Idempotent.
-- ==============================================================================
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES (
  'purchasing', 'Alternative requests for quotation', '/purchasing/orders/:id', 'PurchaseOrderDetailScreen', 'Home -> Purchasing -> a request', 'both',
  'Ask several vendors for the same products: on a request for quotation, Create alternative copies its products and quantities into a new request for another vendor, priced from that vendor''s price list. Requests that are alternatives of each other are listed together on each of them. Compare shows them side by side: unit price after discount, subtotal and expected date per product, the best price per product marked, which vendor did not offer a product, the cheapest complete request and the earliest delivery. Choose confirms that request (it goes for approval when it is at or above the approval amount, as Confirm does) and cancels the other open requests of the group, with the reason. Unlink takes a request out of the group. Requests of another branch or buyer you may not see are not listed.',
  $kb$["create_alternative_rfq", "compare_alternatives", "choose_alternative", "unlink_alternative"]$kb$::jsonb,
  $kb$[{"label": "Create alternative", "location": "A request for quotation, Alternatives panel"}, {"label": "Compare", "location": "A request with alternatives, Alternatives panel"}, {"label": "Choose", "location": "Compare dialog, under each request"}]$kb$::jsonb,
  $kb$["view_purchase_orders", "create_purchase_orders", "confirm_purchase_orders", "cancel_purchase_orders", "edit_purchase_orders"]$kb$::jsonb,
  $kb${"web": ["Open a request for quotation in Purchasing.", "In the Alternatives panel click Create alternative and pick another vendor.", "When the vendors have answered, update their prices, then click Compare.", "Click Choose under the best offer: it is confirmed and the other requests are cancelled."], "mobile": ["Open Home -> Purchasing and tap a request.", "Under Alternatives tap Create alternative and pick the vendor.", "Tap Compare to see prices per product side by side; tap Choose on the best one."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
