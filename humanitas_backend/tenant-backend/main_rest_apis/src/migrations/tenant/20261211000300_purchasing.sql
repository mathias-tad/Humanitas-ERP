-- ==============================================================================
-- Purchasing: requests for quotation and purchase orders (featureslist §3; Odoo Purchase).
--
-- A request for quotation (RFQ) and the purchase order it becomes are one record, like sales:
-- draft (RFQ) -> sent -> to_approve (above the company's approval amount) -> purchase (confirmed)
-- -> done (locked), or cancel. Lines hold what was agreed with the vendor: product, the vendor's
-- code and description, quantity, unit price, discount and the tax the vendor charges (VAT15,
-- VAT0, VATEX, TOT2, TOT10). Receipts come from the Purchasing <-> Inventory bridge
-- (purchase_order_receipts) and write qty_received back. Vendor bills are posted in Accounting
-- (financial records stay in one place); the order tracks what is billed once that module exists.
--
-- product_vendor_prices is the vendor price list per product (Odoo supplierinfo): price, minimum
-- quantity, lead time, the vendor's code and name, validity; the first matching row prices a line.
--
-- Company/branch scope (rule 16): 20261211000302_purchasing_scope.sql (after the bridge table of
-- 20261211000301_purchase_stock.sql). Purchasing depends on
-- Products and Contacts (module map, rule 30). Idempotent.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS purchase_sequences (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kind        VARCHAR(30) NOT NULL,
    prefix      VARCHAR(20) NOT NULL DEFAULT '',
    next_number INTEGER     NOT NULL DEFAULT 1 CHECK (next_number > 0),
    company_id  UUID REFERENCES companies(id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_purchase_sequences
    ON purchase_sequences (kind, COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid));
INSERT INTO purchase_sequences (kind, prefix, next_number)
SELECT 'order', 'P', 1 WHERE NOT EXISTS (SELECT 1 FROM purchase_sequences WHERE kind = 'order' AND company_id IS NULL);

-- Purchase settings, per company (the NULL row is shared by every company).
CREATE TABLE IF NOT EXISTS purchase_settings (
    id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    -- Orders worth at least this (untaxed) need approve_purchase_orders; NULL = no second step.
    approval_amount        NUMERIC(20,2) CHECK (approval_amount IS NULL OR approval_amount >= 0),
    -- Days added to today when a line has no vendor lead time.
    default_lead_days      INTEGER     NOT NULL DEFAULT 7 CHECK (default_lead_days BETWEEN 0 AND 365),
    -- Lock an order once it is fully received (Odoo "Lock confirmed orders").
    lock_received_orders   BOOLEAN     NOT NULL DEFAULT false,
    default_terms          TEXT,
    company_id             UUID REFERENCES companies(id) ON DELETE CASCADE,
    branch_id              UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by             UUID,
    updated_by             UUID,
    created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_purchase_settings_company
    ON purchase_settings (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid));
INSERT INTO purchase_settings (default_lead_days)
SELECT 7 WHERE NOT EXISTS (SELECT 1 FROM purchase_settings WHERE company_id IS NULL);

CREATE TABLE IF NOT EXISTS purchase_orders (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name                VARCHAR(64)  NOT NULL,
    state               VARCHAR(10)  NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'sent', 'to_approve', 'purchase', 'done', 'cancel')),
    vendor_id           UUID         NOT NULL REFERENCES contacts(id),
    vendor_name         VARCHAR(255) NOT NULL,
    vendor_tin          VARCHAR(10),
    vendor_vat_number   VARCHAR(30),
    -- The vendor's quotation or order number.
    vendor_reference    VARCHAR(100),
    currency            VARCHAR(3)   NOT NULL DEFAULT 'ETB',
    order_date          TIMESTAMPTZ  NOT NULL DEFAULT now(),
    -- When the goods are expected (the earliest line date).
    date_planned        DATE,
    confirmed_at        TIMESTAMPTZ,
    approved_by         UUID,
    approved_at         TIMESTAMPTZ,
    buyer_id            UUID,
    -- Where the goods are received (Inventory); NULL = the company's first warehouse.
    warehouse_id        UUID REFERENCES inventory_warehouses(id) ON DELETE SET NULL,
    origin              VARCHAR(100),
    payment_terms_days  INTEGER      NOT NULL DEFAULT 0 CHECK (payment_terms_days BETWEEN 0 AND 365),
    notes               TEXT,
    terms               TEXT,
    amount_untaxed      NUMERIC(20,2) NOT NULL DEFAULT 0,
    amount_tax          NUMERIC(20,2) NOT NULL DEFAULT 0,
    amount_total        NUMERIC(20,2) NOT NULL DEFAULT 0,
    cancel_reason       VARCHAR(500),
    company_id          UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id           UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by          UUID,
    updated_by          UUID,
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT chk_purchase_orders_confirmed CHECK (state NOT IN ('purchase', 'done') OR confirmed_at IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_purchase_orders_name
    ON purchase_orders (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));
CREATE INDEX IF NOT EXISTS idx_purchase_orders_state ON purchase_orders (state, order_date DESC);
CREATE INDEX IF NOT EXISTS idx_purchase_orders_vendor ON purchase_orders (vendor_id);

CREATE TABLE IF NOT EXISTS purchase_order_lines (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id            UUID         NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
    sequence            INTEGER      NOT NULL DEFAULT 10,
    display_type        VARCHAR(10)  CHECK (display_type IS NULL OR display_type IN ('section', 'note')),
    product_id          UUID REFERENCES products(id),
    name                TEXT         NOT NULL DEFAULT '',
    vendor_product_code VARCHAR(64),
    uom_id              UUID,
    quantity            NUMERIC(20,4) NOT NULL DEFAULT 0,
    unit_price          NUMERIC(20,2) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
    -- 'vendor' from the vendor price list, 'cost' from the product's cost, 'manual' when typed.
    price_source        VARCHAR(10)  NOT NULL DEFAULT 'cost' CHECK (price_source IN ('vendor', 'cost', 'manual')),
    discount_percent    NUMERIC(7,4) NOT NULL DEFAULT 0 CHECK (discount_percent >= 0 AND discount_percent <= 100),
    tax_code            VARCHAR(5)   CHECK (tax_code IS NULL OR tax_code IN ('VAT15', 'VAT0', 'VATEX', 'TOT2', 'TOT10')),
    pre_tax_value       NUMERIC(20,2) NOT NULL DEFAULT 0,
    tax_amount          NUMERIC(20,2) NOT NULL DEFAULT 0,
    total               NUMERIC(20,2) NOT NULL DEFAULT 0,
    date_planned        DATE,
    qty_received        NUMERIC(20,4) NOT NULL DEFAULT 0,
    qty_billed          NUMERIC(20,4) NOT NULL DEFAULT 0,
    company_id          UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id           UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT chk_purchase_order_lines_product CHECK (
        display_type IS NOT NULL OR (product_id IS NOT NULL AND quantity > 0 AND tax_code IS NOT NULL)
    )
);
CREATE INDEX IF NOT EXISTS idx_purchase_order_lines_order ON purchase_order_lines (order_id, sequence);
CREATE INDEX IF NOT EXISTS idx_purchase_order_lines_product ON purchase_order_lines (product_id) WHERE product_id IS NOT NULL;

-- Vendor price list per product (Odoo supplierinfo).
CREATE TABLE IF NOT EXISTS product_vendor_prices (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id          UUID         NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    vendor_id           UUID         NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
    sequence            INTEGER      NOT NULL DEFAULT 10,
    vendor_product_code VARCHAR(64),
    vendor_product_name VARCHAR(255),
    min_quantity        NUMERIC(20,4) NOT NULL DEFAULT 0 CHECK (min_quantity >= 0),
    price               NUMERIC(20,2) NOT NULL DEFAULT 0 CHECK (price >= 0),
    currency            VARCHAR(3)   NOT NULL DEFAULT 'ETB',
    lead_days           INTEGER      NOT NULL DEFAULT 0 CHECK (lead_days BETWEEN 0 AND 365),
    valid_from          DATE,
    valid_to            DATE,
    company_id          UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id           UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by          UUID,
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT chk_product_vendor_prices_dates CHECK (valid_to IS NULL OR valid_from IS NULL OR valid_to >= valid_from)
);
CREATE INDEX IF NOT EXISTS idx_product_vendor_prices_product ON product_vendor_prices (product_id, sequence);
CREATE INDEX IF NOT EXISTS idx_product_vendor_prices_vendor ON product_vendor_prices (vendor_id);
