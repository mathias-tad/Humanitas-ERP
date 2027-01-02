-- ==============================================================================
-- Purchasing round 4: purchase agreements (blanket orders and calls for tender),
-- vendor scorecards, purchase return workflow with reasons and inspection.
-- Every table carries company_id and branch_id (rule 16).
-- Idempotent and safe to run twice (rule 24.5).
-- ==============================================================================

-- ── 1. Purchase agreements (blanket orders & calls for tender) ──────────────

CREATE TABLE IF NOT EXISTS purchase_agreements (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            VARCHAR(64),
    agreement_type  VARCHAR(20) NOT NULL DEFAULT 'blanket'
                    CHECK (agreement_type IN ('blanket', 'tender')),
    state           VARCHAR(20) NOT NULL DEFAULT 'draft'
                    CHECK (state IN ('draft', 'confirmed', 'closed', 'cancel')),
    vendor_id       UUID REFERENCES contacts(id),
    buyer_id        UUID,
    start_date      DATE,
    end_date        DATE,
    ordering_date   DATE,
    currency        VARCHAR(3) NOT NULL DEFAULT 'ETB',
    amount_limit    NUMERIC(20,2) NOT NULL DEFAULT 0,
    amount_ordered  NUMERIC(20,2) NOT NULL DEFAULT 0,
    notes           TEXT,
    terms           TEXT,
    confirmed_at    TIMESTAMPTZ,
    confirmed_by    UUID,
    closed_at       TIMESTAMPTZ,
    cancelled_at    TIMESTAMPTZ,
    cancel_reason   VARCHAR(500),
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by      UUID,
    updated_by      UUID,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_purchase_agreements_type ON purchase_agreements (agreement_type);
CREATE INDEX IF NOT EXISTS idx_purchase_agreements_state ON purchase_agreements (state);
CREATE INDEX IF NOT EXISTS idx_purchase_agreements_vendor ON purchase_agreements (vendor_id);
CREATE INDEX IF NOT EXISTS idx_purchase_agreements_scope ON purchase_agreements (company_id, branch_id);

CREATE TABLE IF NOT EXISTS purchase_agreement_lines (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agreement_id    UUID NOT NULL REFERENCES purchase_agreements(id) ON DELETE CASCADE,
    sequence        INTEGER NOT NULL DEFAULT 10,
    product_id      UUID REFERENCES products(id),
    name            VARCHAR(500) NOT NULL DEFAULT '',
    quantity        NUMERIC(20,4) NOT NULL DEFAULT 0 CHECK (quantity >= 0),
    unit_price      NUMERIC(20,4) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
    quantity_ordered NUMERIC(20,4) NOT NULL DEFAULT 0,
    uom_id          UUID REFERENCES uoms(id),
    tax_code        VARCHAR(10),
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_purchase_agreement_lines_parent ON purchase_agreement_lines (agreement_id);

-- Link purchase orders back to the agreement they were created from.
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS agreement_id UUID
    REFERENCES purchase_agreements(id);
CREATE INDEX IF NOT EXISTS idx_purchase_orders_agreement
    ON purchase_orders (agreement_id) WHERE agreement_id IS NOT NULL;

-- Sequence for agreement numbers.
ALTER TABLE invoice_sequences DROP CONSTRAINT IF EXISTS invoice_sequences_kind_check;
ALTER TABLE invoice_sequences ADD CONSTRAINT invoice_sequences_kind_check
    CHECK (kind IN ('INV', 'CRE', 'DEB', 'PAY', 'BILL', 'BPAY', 'WHC', 'BBAT', 'BCRE', 'BDEB', 'LC', 'PR', 'PA', 'RET'));

INSERT INTO invoice_sequences (kind, prefix, year)
SELECT v.kind, v.prefix, 0 FROM (VALUES ('PA', 'PA'), ('RET', 'RET')) AS v(kind, prefix)
WHERE NOT EXISTS (SELECT 1 FROM invoice_sequences s WHERE s.kind = v.kind AND s.company_id IS NULL AND s.year = 0);

-- ── 2. Vendor scorecards ────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS vendor_scorecards (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vendor_id             UUID NOT NULL REFERENCES contacts(id),
    period                VARCHAR(10) NOT NULL,
    on_time_delivery      NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (on_time_delivery >= 0 AND on_time_delivery <= 100),
    price_score           NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (price_score >= 0 AND price_score <= 100),
    quality_score         NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (quality_score >= 0 AND quality_score <= 100),
    responsiveness_score  NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (responsiveness_score >= 0 AND responsiveness_score <= 100),
    overall_score         NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (overall_score >= 0 AND overall_score <= 100),
    orders_evaluated      INTEGER NOT NULL DEFAULT 0,
    receipts_evaluated    INTEGER NOT NULL DEFAULT 0,
    notes                 TEXT,
    company_id            UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id             UUID REFERENCES branches(id) ON DELETE SET NULL,
    calculated_by         UUID,
    calculated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_vendor_scorecard_period
    ON vendor_scorecards (vendor_id, period, COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid));
CREATE INDEX IF NOT EXISTS idx_vendor_scorecards_vendor ON vendor_scorecards (vendor_id);
CREATE INDEX IF NOT EXISTS idx_vendor_scorecards_scope ON vendor_scorecards (company_id, branch_id);

-- ── 3. Purchase return workflow (reasons + inspection + credit note) ────────

CREATE TABLE IF NOT EXISTS purchase_return_reasons (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code                VARCHAR(30) NOT NULL,
    name                VARCHAR(255) NOT NULL,
    requires_inspection BOOLEAN NOT NULL DEFAULT true,
    is_active           BOOLEAN NOT NULL DEFAULT true,
    company_id          UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id           UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_purchase_return_reason_code
    ON purchase_return_reasons (code, COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- Seed default return reasons.
INSERT INTO purchase_return_reasons (code, name, requires_inspection) VALUES
    ('damaged', 'Damaged goods', true),
    ('wrong_item', 'Wrong item received', true),
    ('quality_fail', 'Quality inspection failed', true),
    ('overshipment', 'Over-shipment', false),
    ('not_ordered', 'Item not ordered', false),
    ('defective', 'Defective product', true),
    ('expired', 'Expired or near-expiry', false),
    ('other', 'Other', true)
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS purchase_returns (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name              VARCHAR(64),
    state             VARCHAR(20) NOT NULL DEFAULT 'draft'
                      CHECK (state IN ('draft', 'approved', 'received', 'inspected', 'done', 'cancel')),
    order_id          UUID REFERENCES purchase_orders(id),
    vendor_id         UUID NOT NULL REFERENCES contacts(id),
    reason_id         UUID REFERENCES purchase_return_reasons(id),
    reason_notes      TEXT,
    inspection_notes  TEXT,
    inspected_by      UUID,
    inspected_at      TIMESTAMPTZ,
    credit_note_id    UUID REFERENCES vendor_bills(id),
    transfer_id       UUID,
    approved_by       UUID,
    approved_at       TIMESTAMPTZ,
    completed_at      TIMESTAMPTZ,
    completed_by      UUID,
    cancelled_at      TIMESTAMPTZ,
    cancel_reason     VARCHAR(500),
    company_id        UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id         UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by        UUID,
    updated_by        UUID,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_purchase_returns_state ON purchase_returns (state);
CREATE INDEX IF NOT EXISTS idx_purchase_returns_vendor ON purchase_returns (vendor_id);
CREATE INDEX IF NOT EXISTS idx_purchase_returns_order ON purchase_returns (order_id) WHERE order_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_purchase_returns_scope ON purchase_returns (company_id, branch_id);

CREATE TABLE IF NOT EXISTS purchase_return_lines (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    return_id       UUID NOT NULL REFERENCES purchase_returns(id) ON DELETE CASCADE,
    sequence        INTEGER NOT NULL DEFAULT 10,
    product_id      UUID REFERENCES products(id),
    name            VARCHAR(500) NOT NULL DEFAULT '',
    quantity        NUMERIC(20,4) NOT NULL DEFAULT 1 CHECK (quantity > 0),
    uom_id          UUID REFERENCES uoms(id),
    unit_price      NUMERIC(20,4) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
    tax_code        VARCHAR(10),
    received_qty    NUMERIC(20,4) NOT NULL DEFAULT 0,
    restock_qty     NUMERIC(20,4) NOT NULL DEFAULT 0,
    scrap_qty       NUMERIC(20,4) NOT NULL DEFAULT 0,
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_purchase_return_lines_parent ON purchase_return_lines (return_id);

-- The return transfer (return_out) that takes a return's goods out of stock (Purchasing-Inventory bridge).
ALTER TABLE purchase_returns ADD COLUMN IF NOT EXISTS transfer_id UUID REFERENCES inventory_transfers(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_purchase_returns_transfer ON purchase_returns (transfer_id) WHERE transfer_id IS NOT NULL;
