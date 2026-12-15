-- ==============================================================================
-- Vendor bills (featureslist §3 and §5; Odoo Accounting -> Vendors -> Bills): what suppliers
-- charge, kept in Invoicing so every financial record lives in one place. A draft holds the vendor
-- (snapshotted), the vendor's own invoice number and lines; posting numbers it (BILL/2026/00001)
-- and fixes it; payments (BPAY/2026/00001) settle it.
--
-- Purchasing builds on it through the Purchasing <-> Invoicing bridge: a bill made from a purchase
-- order names it in source_model/source_id and each line its order line (source_line_id); the
-- bridge checks the bill against the order and its receipts when it is posted (3-way match) and
-- writes the billed quantities back on the order. Invoicing never reads purchase tables.
-- Every table carries company_id and branch_id (rule 16). Idempotent.
-- ==============================================================================

ALTER TABLE invoice_sequences DROP CONSTRAINT IF EXISTS invoice_sequences_kind_check;
ALTER TABLE invoice_sequences ADD CONSTRAINT invoice_sequences_kind_check
    CHECK (kind IN ('INV', 'CRE', 'DEB', 'PAY', 'BILL', 'BPAY'));
INSERT INTO invoice_sequences (kind, prefix, year)
SELECT v.kind, v.prefix, 0 FROM (VALUES ('BILL', 'BILL'), ('BPAY', 'BPAY')) AS v(kind, prefix)
WHERE NOT EXISTS (SELECT 1 FROM invoice_sequences s WHERE s.kind = v.kind AND s.company_id IS NULL AND s.year = 0);

CREATE TABLE IF NOT EXISTS vendor_bills (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    -- NULL while draft; the company's next BILL number when posted.
    name                VARCHAR(64),
    state               VARCHAR(10)  NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'posted', 'cancel')),
    payment_state       VARCHAR(12)  NOT NULL DEFAULT 'not_paid' CHECK (payment_state IN ('not_paid', 'partial', 'paid')),
    vendor_id           UUID         NOT NULL REFERENCES contacts(id),
    vendor_name         VARCHAR(255) NOT NULL,
    vendor_tin          VARCHAR(20),
    vendor_vat_number   VARCHAR(30),
    -- The vendor's own invoice number (needed to post; never twice for the same vendor).
    vendor_reference    VARCHAR(100),
    bill_date           DATE         NOT NULL DEFAULT CURRENT_DATE,
    due_date            DATE,
    payment_terms_days  INTEGER      NOT NULL DEFAULT 0 CHECK (payment_terms_days BETWEEN 0 AND 365),
    currency            VARCHAR(3)   NOT NULL DEFAULT 'ETB',
    -- Where it came from: a purchase order (source_model 'purchase_order').
    source_model        VARCHAR(30),
    source_id           UUID,
    origin              VARCHAR(100),
    notes               TEXT,
    amount_untaxed      NUMERIC(20,2) NOT NULL DEFAULT 0,
    amount_tax          NUMERIC(20,2) NOT NULL DEFAULT 0,
    amount_total        NUMERIC(20,2) NOT NULL DEFAULT 0,
    -- Tax withheld at source on the payment (kept by the buyer, paid to the tax office).
    amount_withholding  NUMERIC(20,2) NOT NULL DEFAULT 0 CHECK (amount_withholding >= 0),
    -- What is paid to the vendor: total less withholding.
    amount_due          NUMERIC(20,2) NOT NULL DEFAULT 0,
    amount_paid         NUMERIC(20,2) NOT NULL DEFAULT 0 CHECK (amount_paid >= 0),
    amount_residual     NUMERIC(20,2) NOT NULL DEFAULT 0,
    -- 3-way match with the purchase order and its receipts: matched, exception (accepted
    -- differences, listed in match_note) or no_order (a bill typed by hand).
    match_state         VARCHAR(12)  NOT NULL DEFAULT 'no_order' CHECK (match_state IN ('no_order', 'matched', 'exception')),
    match_note          VARCHAR(1000),
    posted_at           TIMESTAMPTZ,
    posted_by           UUID,
    cancelled_at        TIMESTAMPTZ,
    cancel_reason       VARCHAR(500),
    company_id          UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id           UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by          UUID,
    updated_by          UUID,
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT chk_vendor_bills_posted CHECK (state <> 'posted' OR (name IS NOT NULL AND posted_at IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_vendor_bills_name
    ON vendor_bills (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid), name) WHERE name IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_vendor_bills_vendor ON vendor_bills (vendor_id);
CREATE INDEX IF NOT EXISTS idx_vendor_bills_source ON vendor_bills (source_model, source_id) WHERE source_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_vendor_bills_state ON vendor_bills (state, payment_state, due_date);
CREATE INDEX IF NOT EXISTS idx_vendor_bills_scope ON vendor_bills (company_id, branch_id);

CREATE TABLE IF NOT EXISTS vendor_bill_lines (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bill_id           UUID NOT NULL REFERENCES vendor_bills(id) ON DELETE CASCADE,
    sequence          INTEGER NOT NULL DEFAULT 10,
    display_type      VARCHAR(10) CHECK (display_type IS NULL OR display_type IN ('section', 'note')),
    product_id        UUID REFERENCES products(id),
    name              VARCHAR(500) NOT NULL DEFAULT '',
    uom_id            UUID,
    quantity          NUMERIC(20,4) NOT NULL DEFAULT 1,
    unit_price        NUMERIC(20,4) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
    discount_percent  NUMERIC(6,3)  NOT NULL DEFAULT 0 CHECK (discount_percent BETWEEN 0 AND 100),
    tax_code          VARCHAR(10),
    pre_tax_value     NUMERIC(20,2) NOT NULL DEFAULT 0,
    tax_amount        NUMERIC(20,2) NOT NULL DEFAULT 0,
    total             NUMERIC(20,2) NOT NULL DEFAULT 0,
    -- The purchase order line it bills (Purchasing <-> Invoicing bridge).
    source_line_id    UUID,
    company_id        UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id         UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_vendor_bill_lines_product CHECK (display_type IS NOT NULL OR quantity > 0)
);
CREATE INDEX IF NOT EXISTS idx_vendor_bill_lines_bill ON vendor_bill_lines (bill_id, sequence);
CREATE INDEX IF NOT EXISTS idx_vendor_bill_lines_source ON vendor_bill_lines (source_line_id) WHERE source_line_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS vendor_bill_payments (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bill_id            UUID NOT NULL REFERENCES vendor_bills(id) ON DELETE RESTRICT,
    name               VARCHAR(64) NOT NULL,
    state              VARCHAR(10) NOT NULL DEFAULT 'posted' CHECK (state IN ('posted', 'cancel')),
    payment_date       DATE NOT NULL DEFAULT CURRENT_DATE,
    amount             NUMERIC(20,2) NOT NULL CHECK (amount > 0),
    payment_mode       VARCHAR(30) NOT NULL DEFAULT 'Local Bank Transfer',
    reference          VARCHAR(100),
    bank_name          VARCHAR(100),
    account_number     VARCHAR(50),
    memo               VARCHAR(255),
    cancelled_at       TIMESTAMPTZ,
    cancel_reason      VARCHAR(500),
    company_id         UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id          UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by         UUID,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_vendor_bill_payments_bill ON vendor_bill_payments (bill_id);
