-- AI knowledge base (AGENTS.md rule 20): purchasing bridge automations — MTO → RFQ and consignment → vendor bill.
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'purchasing', 'MTO to RFQ Automation', '/purchasing/rfqs', 'PurchaseOrdersScreen', 'Home -> Purchasing -> Requests for Quotation', 'both',
  'When a sales order with make-to-order (MTO) products is confirmed and the product has a preferred vendor, the system automatically creates a Request for Quotation (RFQ) addressed to that vendor. If the vendor already has an open draft RFQ for the same company and branch, the product is added as a new line instead of creating a separate RFQ. The RFQ line links back to the sale order line and the MTO receipt so that confirming the purchase order feeds the receipt. If the product has no vendor price, no RFQ is created and a notification is sent to users with the edit_vendor_prices permission. Cancelling the sale order cancels the linked RFQ lines when they are still in draft. The automation never creates a second line for the same sale line.',
  $kb$["view_purchase_orders", "create_purchase_orders"]$kb$::jsonb,
  $kb$[{"label": "Source link", "location": "Sidebar of the RFQ page when origin starts with 'from S' — links back to the sales order"}]$kb$::jsonb,
  $kb$["view_purchase_orders", "view_sales_orders"]$kb$::jsonb,
  $kb${"web": ["Confirm a sales order that has MTO products with a vendor price. The system creates or extends an RFQ automatically.", "Go to Purchasing -> Requests for Quotation. The new RFQ shows origin 'from SOxxxxx' with a link to the sales order.", "If the product has no vendor, add a vendor price in Products -> Vendor Prices, then re-confirm the order or create the RFQ manually from the Replenishment page."], "mobile": ["Open a confirmed sales order with MTO products. The RFQ is created automatically.", "Navigate to Purchasing -> Requests for Quotation to see the auto-created RFQ.", "If a notification says a product needs a vendor, go to Products and add a vendor price."]}$kb$::jsonb
),
(
  'purchasing', 'Consignment to Vendor Bill Automation', '/invoicing/vendor-bills', 'VendorBillsScreen', 'Home -> Invoicing -> Vendor Bills', 'both',
  'When consignment stock is consumed (ownership transfers from the vendor to the company), the system automatically creates or extends a draft vendor bill for the vendor who owns the stock. One draft bill is maintained per vendor, company and branch. Each consumption becomes a bill line priced at the consignment unit cost. Reversing a consumption removes the bill line if the bill is still a draft; if the bill has been posted, the reversal records a timeline note that a vendor credit note is needed. The automation never bills the same consumption twice.',
  $kb$["view_vendor_bills", "consume_consignment_stock"]$kb$::jsonb,
  $kb$[{"label": "Consume", "location": "Each row in Inventory -> Consignment Stock with stock > 0"}]$kb$::jsonb,
  $kb$["view_vendor_bills", "consume_consignment_stock"]$kb$::jsonb,
  $kb${"web": ["Go to Inventory -> Consignment Stock (/inventory/consignment). Click Consume on a row and confirm the quantity.", "The system creates a vendor bill automatically. Go to Invoicing -> Vendor Bills to see the draft bill for the vendor.", "Additional consumptions from the same vendor are added as lines to the existing draft.", "Post the bill when ready. If a consumption is reversed after posting, check the timeline for credit note instructions."], "mobile": ["Open Inventory -> Consignment Stock in the app. Tap a row and consume the quantity.", "The vendor bill is created automatically. Open Invoicing -> Vendor Bills to see it.", "Reverse a consumption from the consumption history if needed."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
