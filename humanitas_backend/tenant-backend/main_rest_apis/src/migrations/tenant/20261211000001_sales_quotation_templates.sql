-- ==============================================================================
-- Quotation templates, optional products and line margins (featureslist §4 "Optional item upsells,
-- accessories add-ons, and bundle packages within quotes"; Odoo-parity "Quotation templates with
-- optional products").
--  * sales_order_options: products offered on a quotation but not ordered; they are outside the
--    totals, deliveries and invoices until the customer takes one (it then becomes a line).
--  * sales_quotation_templates (+ lines): products, sections, notes and optional products, validity,
--    notes and terms that fill a new quotation; prices come from the customer's price list then.
-- Company/branch scope (rule 16): 20261211000002_sales_quotation_templates_scope.sql. Idempotent.
-- ==============================================================================
CREATE TABLE IF NOT EXISTS sales_quotation_templates (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name              VARCHAR(150) NOT NULL,
    validity_days     INTEGER CHECK (validity_days IS NULL OR (validity_days >= 0 AND validity_days <= 365)),
    notes             TEXT,
    terms             TEXT,
    is_active         BOOLEAN NOT NULL DEFAULT true,
    company_id        UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id         UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by        UUID,
    updated_by        UUID,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sales_quotation_template_lines (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    template_id       UUID NOT NULL REFERENCES sales_quotation_templates(id) ON DELETE CASCADE,
    sequence          INTEGER NOT NULL DEFAULT 10,
    is_optional       BOOLEAN NOT NULL DEFAULT false,
    display_type      VARCHAR(10) CHECK (display_type IS NULL OR display_type IN ('section', 'note')),
    product_id        UUID REFERENCES products(id) ON DELETE CASCADE,
    name              TEXT,
    quantity          NUMERIC(20,4) NOT NULL DEFAULT 1 CHECK (quantity >= 0),
    discount_percent  NUMERIC(7,4) NOT NULL DEFAULT 0 CHECK (discount_percent >= 0 AND discount_percent <= 100),
    company_id        UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id         UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_sqtl_kind CHECK ((display_type IS NULL AND product_id IS NOT NULL) OR (display_type IS NOT NULL AND product_id IS NULL)),
    CONSTRAINT chk_sqtl_optional CHECK (NOT is_optional OR display_type IS NULL)
);
CREATE INDEX IF NOT EXISTS idx_sqtl_template ON sales_quotation_template_lines (template_id, sequence);

CREATE TABLE IF NOT EXISTS sales_order_options (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id          UUID NOT NULL REFERENCES sales_orders(id) ON DELETE CASCADE,
    sequence          INTEGER NOT NULL DEFAULT 10,
    product_id        UUID NOT NULL REFERENCES products(id),
    name              TEXT NOT NULL,
    quantity          NUMERIC(20,4) NOT NULL DEFAULT 1 CHECK (quantity > 0),
    unit_price        NUMERIC(20,2) NOT NULL DEFAULT 0,
    price_source      VARCHAR(10) NOT NULL DEFAULT 'base',
    discount_percent  NUMERIC(7,4) NOT NULL DEFAULT 0 CHECK (discount_percent >= 0 AND discount_percent <= 100),
    company_id        UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id         UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_sales_order_options_order ON sales_order_options (order_id, sequence);

ALTER TABLE sales_orders ADD COLUMN IF NOT EXISTS template_id UUID REFERENCES sales_quotation_templates(id) ON DELETE SET NULL;

INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'sales', 'Quotation templates, optional products and margins', '/sales/templates', 'SalesOrdersScreen', 'Home -> Sales -> a quotation', 'both',
  'Quotation templates hold the products, sections, notes and optional products, the validity and the terms that a new quotation starts from; prices always come from the customer''s price list. Optional products are offered on the quotation and printed under the lines, outside the total; when the customer takes one, Add to order moves it into the lines and the totals. People allowed to see margins see the cost, the margin and the margin % of every line and of the quotation, from the product''s cost.',
  $kb$["manage_quotation_templates", "use_quotation_template", "add_optional_product", "view_sales_margins"]$kb$::jsonb,
  $kb$[{"label": "Quotation templates", "location": "Sales -> Quotation templates"}, {"label": "Template", "location": "A new quotation, above the lines"}, {"label": "Optional products", "location": "A quotation, under the lines"}, {"label": "Add to order", "location": "Each optional product (web and mobile)"}, {"label": "Margin", "location": "Line column and totals box, for people who may see margins"}]$kb$::jsonb,
  $kb$["view_sales_orders", "create_sales_orders", "edit_sales_orders", "manage_quotation_templates", "view_sales_margins"]$kb$::jsonb,
  $kb${"web": ["Open Sales -> Quotation templates, click New, add products, sections, notes and optional products, set the validity and terms, and save.", "On a new quotation pick the customer, then choose a Template: its lines, optional products, notes and terms fill the quotation.", "Under the lines, add optional products; click Add to order when the customer takes one.", "With view_sales_margins, the Margin column and the totals box show cost and margin."], "mobile": ["Open Home -> Sales and a quotation: optional products are listed under the lines.", "Tap Add to order on an optional product the customer takes; the totals update."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
