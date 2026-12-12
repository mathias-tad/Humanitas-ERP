-- ==============================================================================
-- Sales Returns (RMA), Inspection, Refunds & Customer Store Credit (featureslist §4).
-- Idempotent.
-- ==============================================================================
ALTER TABLE sales_settings
    ADD COLUMN IF NOT EXISTS return_window_days INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS return_approval_required BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS sales_returns (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name                    VARCHAR(64) NOT NULL,
    state                   VARCHAR(20) NOT NULL DEFAULT 'draft'
                            CHECK (state IN ('draft', 'approved', 'received', 'inspected', 'done', 'cancelled')),
    customer_id             UUID NOT NULL REFERENCES contacts(id),
    customer_name           VARCHAR(255) NOT NULL DEFAULT '',
    sale_order_id           UUID REFERENCES sales_orders(id) ON DELETE SET NULL,
    invoice_id              UUID REFERENCES invoices(id) ON DELETE SET NULL,
    return_transfer_id      UUID,
    replacement_transfer_id UUID,
    credit_note_id          UUID REFERENCES invoices(id) ON DELETE SET NULL,
    reason                  VARCHAR(30) NOT NULL DEFAULT 'damaged'
                            CHECK (reason IN ('damaged', 'wrong_item', 'not_as_described', 'other')),
    reason_note             TEXT,
    resolution_type         VARCHAR(30)
                            CHECK (resolution_type IS NULL OR resolution_type IN ('credit_note', 'replacement', 'refund', 'store_credit')),
    refund_payment_mode     VARCHAR(30),
    refund_reference        VARCHAR(120),
    refund_date             DATE,
    refund_amount           NUMERIC(20, 2) NOT NULL DEFAULT 0,
    approved_at             TIMESTAMPTZ,
    approved_by             UUID REFERENCES users(id) ON DELETE SET NULL,
    received_at             TIMESTAMPTZ,
    inspected_at            TIMESTAMPTZ,
    inspected_by            UUID REFERENCES users(id) ON DELETE SET NULL,
    done_at                 TIMESTAMPTZ,
    cancelled_at            TIMESTAMPTZ,
    company_id              UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id               UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by              UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_by              UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_sales_returns_company_name
    ON sales_returns (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid), name);
CREATE INDEX IF NOT EXISTS idx_sales_returns_customer ON sales_returns (customer_id);
CREATE INDEX IF NOT EXISTS idx_sales_returns_order ON sales_returns (sale_order_id) WHERE sale_order_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_sales_returns_invoice ON sales_returns (invoice_id) WHERE invoice_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS sales_return_sequences (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id  UUID REFERENCES companies(id) ON DELETE CASCADE,
    branch_id   UUID REFERENCES branches(id) ON DELETE SET NULL,
    year        INTEGER NOT NULL,
    next_number INTEGER NOT NULL DEFAULT 1
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_sales_return_sequences_company_year
    ON sales_return_sequences (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid), year);

CREATE TABLE IF NOT EXISTS sales_return_lines (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    return_id           UUID NOT NULL REFERENCES sales_returns(id) ON DELETE CASCADE,
    sale_order_line_id  UUID REFERENCES sales_order_lines(id) ON DELETE SET NULL,
    invoice_line_id     UUID REFERENCES invoice_lines(id) ON DELETE SET NULL,
    product_id          UUID NOT NULL REFERENCES products(id),
    product_name        VARCHAR(255) NOT NULL DEFAULT '',
    quantity            NUMERIC(20, 4) NOT NULL CHECK (quantity > 0),
    received_qty        NUMERIC(20, 4) NOT NULL DEFAULT 0,
    restock_qty         NUMERIC(20, 4) NOT NULL DEFAULT 0,
    scrap_qty           NUMERIC(20, 4) NOT NULL DEFAULT 0,
    replace_qty         NUMERIC(20, 4) NOT NULL DEFAULT 0,
    unit_price          NUMERIC(20, 2) NOT NULL DEFAULT 0,
    company_id          UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id           UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_sales_return_lines_return ON sales_return_lines (return_id);

CREATE TABLE IF NOT EXISTS customer_store_credits (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
    amount      NUMERIC(20, 2) NOT NULL,
    source_type VARCHAR(30) NOT NULL DEFAULT 'rma_refund',
    source_id   UUID,
    reference   VARCHAR(120),
    note        TEXT,
    company_id  UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id   UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by  UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_customer_store_credits_customer ON customer_store_credits (customer_id);
