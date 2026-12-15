-- ==============================================================================
-- AI knowledge (rule 20): vendor bills, payments to vendors and the 3-way match with purchase
-- orders, on the web and the phone. Idempotent.
-- ==============================================================================
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'invoicing', 'Vendor bills and payments to vendors', '/invoicing/bills', 'VendorBillsScreen', 'Home -> Vendor Bills', 'both',
  'A vendor bill records what a supplier charges. A draft holds the vendor, the vendor''s own invoice number (Bill reference, needed to post and never used twice for the same vendor), the bill date, payment terms and lines with the tax the vendor charges (VAT 15% from a VAT-registered vendor, turnover tax 2% on goods or 10% on services otherwise; changeable per line). Tax withheld at source is entered on the bill and is not paid to the vendor. Post gives the bill its number (BILL/2026/00001); a posted bill without payments can go back to draft or be cancelled. Register payment records what was paid (bank transfer, cash, cheque, CPO, Telebirr...), never more than what is left; a payment is cancelled, never edited. The list shows drafts, bills to pay, overdue bills and bills posted with differences from their purchase order, with what is owed in total. Export the list as CSV.',
  $kb$["create_vendor_bill", "edit_vendor_bill", "post_vendor_bill", "reset_vendor_bill", "cancel_vendor_bill", "delete_vendor_bill", "register_bill_payment", "cancel_bill_payment", "export_vendor_bills"]$kb$::jsonb,
  $kb$[{"label": "New bill", "location": "Invoicing -> Vendor Bills"}, {"label": "Post / Reset to draft / Cancel", "location": "A bill, top bar"}, {"label": "Register payment", "location": "A posted bill"}, {"label": "Export", "location": "Invoicing -> Vendor Bills"}]$kb$::jsonb,
  $kb$["view_vendor_bills", "create_vendor_bills", "edit_vendor_bills", "delete_vendor_bills", "post_vendor_bills", "reset_vendor_bills", "cancel_vendor_bills", "export_vendor_bills", "register_bill_payments", "cancel_bill_payments"]$kb$::jsonb,
  $kb${"web": ["Open Invoicing -> Vendor Bills and click New bill.", "Pick the vendor, type the vendor's invoice number in Bill reference, and add the lines.", "Click Post.", "On a posted bill click Register payment, enter the amount, date and how it was paid."], "mobile": ["Open Home -> Vendor Bills; the chips switch between To pay, Overdue, Drafts and All.", "Tap a bill to see its lines, totals and payments.", "Tap Post on a draft, or Register payment on a posted bill and enter the amount."]}$kb$::jsonb
),
(
  'invoicing', 'Bills from purchase orders and the 3-way match', '/purchasing/orders/:id', 'PurchaseOrderDetailScreen', 'Home -> Purchasing -> an order', 'both',
  'With Purchasing, a confirmed purchase order shows a Bills panel: its billing status (Nothing to bill, Waiting bills, Fully billed), what is billed and still to pay, and each line ordered, received and billed. Create bill makes a draft for what can be billed now: goods as they are received when the order has receipts (else as ordered), services as ordered, at the order''s prices, discounts and taxes. When a bill made from an order is posted it is checked against the order and its receipts (3-way match): a price different from the order, or more billed than received, is listed and the bill is posted only when you click Post anyway, which marks it Differences accepted. Billed quantities come back on the order lines. An order with posted bills cannot be cancelled; cancelling an order cancels its draft bills.',
  $kb$["create_bill_from_purchase_order", "view_three_way_match", "post_with_differences"]$kb$::jsonb,
  $kb$[{"label": "Create bill", "location": "A confirmed purchase order, Bills panel"}, {"label": "3-way match", "location": "A bill made from a purchase order"}, {"label": "Post anyway", "location": "A bill that differs from its order"}]$kb$::jsonb,
  $kb$["view_vendor_bills", "create_vendor_bills", "post_vendor_bills", "view_purchase_orders"]$kb$::jsonb,
  $kb${"web": ["Open the confirmed purchase order in Purchasing.", "In the Bills panel click Create bill.", "Type the vendor's invoice number and check the lines against the vendor's invoice.", "Click Post; if the bill differs from the order, read the differences and click Post anyway to accept them."], "mobile": ["Open Home -> Purchasing and tap the confirmed order.", "Under Bills tap Create bill.", "Open the bill, enter the vendor's invoice number and tap Post; tap Post anyway to accept differences."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
