-- ==============================================================================
-- AI knowledge base (AGENTS.md rule 20): the e-invoice register and X/Z reports, MoR codes, MoR
-- source systems per branch or POS terminal, MoR fields of many products, and POS payments at MoR
-- (featureslist §39). Idempotent.
-- ==============================================================================
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'einvoicing', 'E-invoice register and X/Z reports', '/accounting/e-invoice-register', 'EinvoiceRegisterScreen', 'Accounting -> E-invoice register', 'both',
  'Accounting -> E-invoice Register & X/Z lists every document sent to MoR: number, MoR system, counter, IRN, MoR status, buyer, untaxed, VAT and total, with filters by date, status, document type and system, and totals net of credit notes (cancelled documents left out). Export CSV or Excel (up to 10,000 rows) needs export_einvoice_reports. The Daily X/Z tab sums one day per MoR system in Ethiopian time: documents by type, VAT by tax code, receipts by payment mode, and the first and last counter; today is an X report (so far), a past day is a Z report (closed). A future day is refused. Print it from the page.',
  $kb$["view_einvoice_reports", "export_einvoice_reports"]$kb$::jsonb,
  $kb$[{"label": "Register / Daily X/Z", "location": "Tabs at the top of the page"}, {"label": "CSV / Excel", "location": "Register tab, above the list"}, {"label": "Print", "location": "Daily X/Z tab"}]$kb$::jsonb,
  $kb$["view_einvoice_reports"]$kb$::jsonb,
  $kb${"web": ["Open Accounting -> E-invoice Register & X/Z.", "Filter by date, status, document type or MoR system; the footer shows net totals.", "Click CSV or Excel to download the list.", "Open Daily X/Z, pick the day and print the report for each system."], "mobile": ["Open Accounting -> E-invoice register.", "Search or pick a status; scroll to load more.", "Open the Daily X/Z tab and pick a day to see each system's totals."]}$kb$::jsonb
),
(
  'einvoicing', 'MoR codes', '/settings/e-invoicing', NULL, NULL, 'web',
  'E-invoicing settings -> MoR codes shows every MoR code list. Units of measure and regions that MoR publishes later can be added (code and name exactly as MoR publishes them) and switched off while nothing uses them; a new unit is then chosen on the unit of measure in Products -> Units. Tax codes, document and transaction types, payment modes and the other lists are read-only because the tax calculation and MoR''s rules depend on them. Each change is in the e-invoicing audit log. This is done on the web; the app reads the same codes.',
  $kb$["view_einvoicing", "manage_einvoicing"]$kb$::jsonb,
  $kb$[{"label": "MoR codes", "location": "Tab of E-invoicing settings"}, {"label": "Add", "location": "Below the Units and Regions lists"}]$kb$::jsonb,
  $kb$["manage_einvoicing"]$kb$::jsonb,
  $kb${"web": ["Open Settings -> E-invoicing and the MoR codes tab.", "Under Units of measure or Regions enter the new code and its name, then click Add.", "Switch a code off when it is no longer used."], "mobile": ["MoR codes are managed on the web app: Settings -> E-invoicing -> MoR codes."]}$kb$::jsonb
),
(
  'einvoicing', 'MoR source systems per branch and POS terminal', '/settings/e-invoicing', NULL, NULL, 'web',
  'E-invoicing settings -> Source systems lists the main MoR system (the one in Connection) and every till, device or branch registered with MoR under its own system number. A document goes out under the system it was first numbered with, else its POS terminal''s system, else its branch''s, else the main one; each system has its own invoice and receipt counters, previous-IRN chain and MoR sign-in, and a payment receipt goes under the system that registered its invoice. Cancel and Verify use the registering system. Add a system with its name, MoR system number, type (POS, smart POS, ERP, CRM) and the POS terminal or branch; Test signs in to MoR as it. A system number can never be changed (switch it off and add the new one); a used system keeps its type. Switched off, its documents go under the branch or main system. Every change is in the e-invoicing audit log, and the X/Z reports are per system. Done on the web.',
  $kb$["view_einvoicing", "manage_einvoicing"]$kb$::jsonb,
  $kb$[{"label": "Source systems", "location": "Tab of E-invoicing settings"}, {"label": "Add system", "location": "Below the list of systems"}, {"label": "Test (plug icon)", "location": "End of each system's row"}]$kb$::jsonb,
  $kb$["manage_einvoicing"]$kb$::jsonb,
  $kb${"web": ["Register the till, device or branch with MoR to get its system number.", "Open Settings -> E-invoicing and the Source systems tab.", "Enter the name, the MoR system number and the type, choose the POS terminal (or a branch), then click Add system.", "Click the plug icon to check MoR accepts the sign-in.", "Use the switch to stop using a system."], "mobile": ["Source systems are set up on the web app: Settings -> E-invoicing -> Source systems. Sales from the app use them automatically."]}$kb$::jsonb
),
(
  'products', 'MoR fields of many products', '/products', NULL, NULL, 'web',
  'On Products, MoR fields (shown when e-invoicing is on) sets the MoR tax code, HS code and excise rate of many products at once: find and tick products, choose what to change (keep, a new value, clear the HS code, or the category''s excise rate) and click Change. Item codes are unique per product, so they change on the product or through the import. Import CSV takes one row per product found by sku (or id) with item_code, tax_code, hs_code, excise_rate and invoice_description columns, comma or semicolon separated; an empty cell keeps the value and - clears an optional one. Check lists each row''s changes and problems (unknown SKU, a tax code MoR does not know, an item code another product has or given twice); nothing is saved until every row is right, then Save writes them all together. Each change is on the product''s history. Set for products needs edit_products; the import needs import_product_mor_fields. Done on the web.',
  $kb$["edit_products", "import_product_mor_fields"]$kb$::jsonb,
  $kb$[{"label": "MoR fields", "location": "Top right of the Products list"}, {"label": "Set for products / Import CSV", "location": "Tabs of the MoR fields window"}, {"label": "Check / Save", "location": "Bottom of the Import CSV tab"}]$kb$::jsonb,
  $kb$["edit_products"]$kb$::jsonb,
  $kb${"web": ["Open Products and click MoR fields.", "Set for products: tick the products, choose the tax code, HS code or excise rate, then click Change.", "Import CSV: choose the file (or paste it), click Check and fix any row it lists.", "Click Save to write every change."], "mobile": ["MoR fields of many products are changed on the web app: Products -> MoR fields."]}$kb$::jsonb
),
(
  'einvoicing', 'POS payments at MoR', '/pos', 'PosScreen', 'POS -> pay an order', 'both',
  'A POS sale paid in full becomes a posted invoice; with auto-send for POS on, it is registered with MoR at once and each payment gets its own MoR sales receipt (RRN) with its real method: cash as CASH, card as Card, Telebirr as Local Bank Transfer with Telebirr as provider, bank transfer as Local Bank Transfer. The invoice''s payment mode is the largest method. Store credit never gets a MoR receipt. A refund registers a credit note pointing at the sale''s IRN, and the money paid back gets no sales receipt (the credit note is the correction). When MoR does not answer, the sale still completes and the document waits in the WORM queue, sent automatically in order once MoR answers.',
  $kb$["view_einvoicing"]$kb$::jsonb,
  $kb$[{"label": "E-invoice status", "location": "On the invoice of the POS order"}]$kb$::jsonb,
  $kb$["view_einvoicing"]$kb$::jsonb,
  $kb${"web": ["Sell and take payment on the POS as usual.", "Open the order's invoice to see its IRN and each payment's RRN.", "If it says queued, MoR did not answer: it is sent automatically."], "mobile": ["Sell and take payment on the POS as usual.", "Open Invoices and the sale's invoice to see its MoR status."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
