-- ==============================================================================
-- Sales: quotations and sales orders (featureslist §4; Odoo Sales -> Orders, and more).
--
-- A quotation and the sales order it becomes are one record (Odoo's sale.order): draft ->
-- sent -> sale (confirmed) -> done (locked), or cancel. The lines snapshot what an invoice will
-- need from the product at the time of sale (AGENTS.md rule 28, EIMS_REFERENCE.md §6): item code,
-- description (100), MoR unit code, tax code, excise rate, nature of supply and HS code, with MoR's
-- limits (unit price 20,2; quantity 20,4). Taxes are computed by the calculation service (rule 8)
-- and stored on the lines and the order; totals_stale marks an order whose figures could not be
-- computed yet (it cannot be sent or confirmed until they are).
--
-- Company/branch scope (rule 16) is wired by 20261129000008_sales_scope.sql, after these tables
-- exist. Sales depends on Products and Contacts only (module map, rule 30); deliveries are added by
-- the Sales-Inventory bridge (20261129000006_sale_stock.sql). Idempotent.
-- ==============================================================================

-- Numbering (S00001...), per company; the shared (NULL) row gives the prefix.
CREATE TABLE IF NOT EXISTS sales_sequences (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kind        VARCHAR(30) NOT NULL,
    prefix      VARCHAR(20) NOT NULL DEFAULT '',
    next_number INTEGER     NOT NULL DEFAULT 1 CHECK (next_number > 0),
    company_id  UUID REFERENCES companies(id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_sales_sequences
    ON sales_sequences (kind, COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid));
INSERT INTO sales_sequences (kind, prefix, next_number)
SELECT 'order', 'S', 1 WHERE NOT EXISTS (SELECT 1 FROM sales_sequences WHERE kind = 'order' AND company_id IS NULL);

-- Sales settings, per company (the NULL row is shared by every company).
CREATE TABLE IF NOT EXISTS sales_settings (
    id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    quotation_validity_days  INTEGER     NOT NULL DEFAULT 30 CHECK (quotation_validity_days BETWEEN 0 AND 365),
    -- What happens when a confirmed order takes a customer over their credit limit.
    credit_limit_check       VARCHAR(5)  NOT NULL DEFAULT 'warn' CHECK (credit_limit_check IN ('off', 'warn', 'block')),
    -- Lock an order as soon as it is confirmed (Odoo "Lock confirmed sales").
    lock_confirmed_orders    BOOLEAN     NOT NULL DEFAULT false,
    default_terms            TEXT,
    company_id               UUID REFERENCES companies(id) ON DELETE CASCADE,
    branch_id                UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by               UUID,
    updated_by               UUID,
    created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at               TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_sales_settings_company
    ON sales_settings (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid));
INSERT INTO sales_settings (quotation_validity_days)
SELECT 30 WHERE NOT EXISTS (SELECT 1 FROM sales_settings WHERE company_id IS NULL);

CREATE TABLE IF NOT EXISTS sales_orders (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name                  VARCHAR(64)  NOT NULL,
    state                 VARCHAR(10)  NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'sent', 'sale', 'done', 'cancel')),
    customer_id           UUID         NOT NULL REFERENCES contacts(id),
    -- Buyer snapshot for the invoice (MoR: LegalName 100, Tin 10, VatNumber 13).
    customer_name         VARCHAR(255) NOT NULL,
    customer_tin          VARCHAR(10),
    customer_vat_number   VARCHAR(30),
    transaction_type      VARCHAR(3)   NOT NULL DEFAULT 'B2C' CHECK (transaction_type IN ('B2C', 'B2B', 'B2G')),
    price_list_id         UUID REFERENCES price_lists(id),
    currency              VARCHAR(3)   NOT NULL DEFAULT 'ETB',
    order_date            TIMESTAMPTZ  NOT NULL DEFAULT now(),
    validity_date         DATE,
    commitment_date       DATE,
    confirmed_at          TIMESTAMPTZ,
    salesperson_id        UUID,
    -- The customer's PO number (MoR PurchaseOrder 100).
    customer_reference    VARCHAR(100),
    origin                VARCHAR(100),
    payment_terms_days    INTEGER      NOT NULL DEFAULT 0 CHECK (payment_terms_days BETWEEN 0 AND 365),
    notes                 TEXT,
    terms                 TEXT,
    -- Figures from the calculation service (MoR value fields are decimal 20,2).
    amount_total_lines    NUMERIC(20,2) NOT NULL DEFAULT 0,
    amount_discount       NUMERIC(20,2) NOT NULL DEFAULT 0,
    amount_excise         NUMERIC(20,2) NOT NULL DEFAULT 0,
    amount_untaxed        NUMERIC(20,2) NOT NULL DEFAULT 0,
    amount_tax            NUMERIC(20,2) NOT NULL DEFAULT 0,
    amount_total          NUMERIC(20,2) NOT NULL DEFAULT 0,
    amount_vat_withheld   NUMERIC(20,2) NOT NULL DEFAULT 0,
    amount_income_withholding NUMERIC(20,2) NOT NULL DEFAULT 0,
    totals_stale          BOOLEAN      NOT NULL DEFAULT false,
    cancel_reason         VARCHAR(500),
    company_id            UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id             UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by            UUID,
    updated_by            UUID,
    created_at            TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at            TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT chk_sales_orders_confirmed CHECK (state NOT IN ('sale', 'done') OR confirmed_at IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_sales_orders_name
    ON sales_orders (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));
CREATE INDEX IF NOT EXISTS idx_sales_orders_state ON sales_orders (state, order_date DESC);
CREATE INDEX IF NOT EXISTS idx_sales_orders_customer ON sales_orders (customer_id);
CREATE INDEX IF NOT EXISTS idx_sales_orders_salesperson ON sales_orders (salesperson_id) WHERE salesperson_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS sales_order_lines (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id            UUID         NOT NULL REFERENCES sales_orders(id) ON DELETE CASCADE,
    sequence            INTEGER      NOT NULL DEFAULT 10,
    -- NULL = a product line; 'section' and 'note' lines only carry text (Odoo).
    display_type        VARCHAR(10)  CHECK (display_type IS NULL OR display_type IN ('section', 'note')),
    product_id          UUID REFERENCES products(id),
    name                TEXT         NOT NULL DEFAULT '',
    -- Snapshot of the product for the invoice (rule 28).
    item_code           VARCHAR(15),
    invoice_description VARCHAR(100),
    uom_id              UUID,
    unit_code           VARCHAR(20),
    nature_of_supply    VARCHAR(10),
    harmonization_code  VARCHAR(15),
    tax_code            VARCHAR(5)   CHECK (tax_code IS NULL OR tax_code IN ('VAT15', 'VAT0', 'VATEX', 'TOT2', 'TOT10')),
    excise_rate         NUMERIC(7,4) NOT NULL DEFAULT 0 CHECK (excise_rate >= 0 AND excise_rate <= 500),
    quantity            NUMERIC(20,4) NOT NULL DEFAULT 0,
    unit_price          NUMERIC(20,2) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
    -- 'rule' / 'base' from the price list, 'manual' when someone typed it.
    price_source        VARCHAR(10)  NOT NULL DEFAULT 'base' CHECK (price_source IN ('rule', 'base', 'manual')),
    discount_percent    NUMERIC(7,4) NOT NULL DEFAULT 0 CHECK (discount_percent >= 0 AND discount_percent <= 100),
    line_total          NUMERIC(20,2) NOT NULL DEFAULT 0,
    discount_amount     NUMERIC(20,2) NOT NULL DEFAULT 0,
    excise_amount       NUMERIC(20,2) NOT NULL DEFAULT 0,
    pre_tax_value       NUMERIC(20,2) NOT NULL DEFAULT 0,
    tax_amount          NUMERIC(20,2) NOT NULL DEFAULT 0,
    total               NUMERIC(20,2) NOT NULL DEFAULT 0,
    -- Filled by the deliveries (Sales-Inventory bridge) and, later, by invoices.
    qty_delivered       NUMERIC(20,4) NOT NULL DEFAULT 0,
    qty_invoiced        NUMERIC(20,4) NOT NULL DEFAULT 0,
    company_id          UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id           UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT chk_sales_order_lines_product CHECK (
        display_type IS NOT NULL OR (product_id IS NOT NULL AND quantity > 0 AND tax_code IS NOT NULL)
    )
);
CREATE INDEX IF NOT EXISTS idx_sales_order_lines_order ON sales_order_lines (order_id, sequence);
CREATE INDEX IF NOT EXISTS idx_sales_order_lines_product ON sales_order_lines (product_id) WHERE product_id IS NOT NULL;
