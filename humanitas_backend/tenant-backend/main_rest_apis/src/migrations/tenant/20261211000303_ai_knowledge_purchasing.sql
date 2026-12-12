-- ==============================================================================
-- AI knowledge for Purchasing (rule 20): requests for quotation, purchase orders, approval,
-- receipts, vendor price lists and requests from replenishment, on the web and the phone. Idempotent.
-- ==============================================================================
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'purchasing', 'Requests for quotation and purchase orders', '/purchasing/orders', 'PurchaseOrdersScreen', 'Home -> Purchasing', 'both',
  'A request for quotation (RFQ) lists what you want to buy from a vendor; prices come from the vendor price list for the quantity (else the product''s cost) and the tax is what the vendor charges (VAT 15% from a VAT-registered vendor, turnover tax otherwise, changeable per line). Mark it sent, then Confirm: it becomes a purchase order and, with Inventory, a receipt is created into the order''s warehouse at the order''s price, so stock is valued at what it cost. Orders worth at least the approval amount in Purchase settings wait for someone who may approve them. Received quantities come back on the order; what has not arrived gets a backorder receipt. An order whose goods arrived cannot be cancelled. Buyers see their own orders unless they may see everyone''s. Print or share the request or order as a PDF; export the list as CSV.',
  $kb$["create_rfq", "send_rfq", "confirm_purchase_order", "approve_purchase_order", "cancel_purchase_order", "lock_purchase_order", "print_purchase_order", "export_purchase_orders", "view_receipts"]$kb$::jsonb,
  $kb$[{"label": "New request", "location": "Purchasing -> Requests for Quotation"}, {"label": "Mark as sent / Confirm / Approve / Cancel", "location": "A request or order, top bar"}, {"label": "Print", "location": "A request or order"}, {"label": "Receipts", "location": "A confirmed order (with Inventory)"}, {"label": "Export", "location": "Purchasing -> Orders list"}]$kb$::jsonb,
  $kb$["view_purchase_orders", "create_purchase_orders", "edit_purchase_orders", "confirm_purchase_orders", "approve_purchase_orders", "cancel_purchase_orders", "lock_purchase_orders", "export_purchase_orders", "delete_purchase_orders", "view_all_purchase_orders"]$kb$::jsonb,
  $kb${"web": ["Open Purchasing -> Requests for Quotation and click New request.", "Pick the vendor, add products and quantities; prices come from the vendor price list.", "Click Mark as sent when you send it, then Confirm when the vendor agrees.", "With Inventory, open Receipts on the order to receive the goods; received quantities update the order."], "mobile": ["Open Home -> Purchasing; the chips switch between Requests, To approve, Orders, To receive and All.", "Tap New request, choose the vendor and add products; the server prices them from the vendor price list.", "Open one to see its lines, totals, receipts and receipt status; Mark as sent, Confirm, Request approval, Approve, Lock or Cancel from the buttons.", "Tap the print icon to print or share the PDF."]}$kb$::jsonb
),
(
  'purchasing', 'Vendor price lists and requests from replenishment', '/purchasing/vendor-prices', NULL, NULL, 'web',
  'The vendor price list says who sells a product, at what price from which quantity, how many days it takes, the vendor''s own code and name, and between which dates. The first matching row prices a purchase line; the first row of a product is its preferred vendor. In Inventory -> Replenishment, Create requests for quotation makes one request per preferred vendor (and warehouse) for the selected products and names the products without a vendor price. Purchase settings hold the approval amount, the default lead time, locking received orders and the default terms.',
  $kb$["edit_vendor_prices", "create_rfqs_from_replenishment", "edit_purchase_settings"]$kb$::jsonb,
  $kb$[{"label": "Vendor prices", "location": "Purchasing -> Vendor prices"}, {"label": "Create requests for quotation", "location": "Inventory -> Replenishment (with Purchasing)"}, {"label": "Settings", "location": "Purchasing -> Settings"}]$kb$::jsonb,
  $kb$["view_vendor_prices", "edit_vendor_prices", "view_purchase_settings", "edit_purchase_settings", "create_purchase_orders"]$kb$::jsonb,
  $kb${"web": ["Open Purchasing -> Vendor Prices, click New price, pick the product and vendor, and enter the price, minimum quantity and lead time.", "In Inventory -> Replenishment, select products and click Create requests for quotation.", "In Purchasing -> Settings set the approval amount and default lead time."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
