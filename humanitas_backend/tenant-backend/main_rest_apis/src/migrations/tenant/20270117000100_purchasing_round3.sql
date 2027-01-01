-- ==============================================================================
-- Purchasing round 3: vendor debit/credit notes, purchase returns, landed costs,
-- purchase requisitions. Every table carries company_id and branch_id (rule 16).
-- Idempotent and safe to run twice (rule 24.5).
-- ==============================================================================

-- ── 1. Vendor debit / credit notes ──────────────────────────────────────────
-- Mirror the customer invoice pattern: document_type (BILL / CRE / DEB) and
-- reversed_bill_id link a note to its original bill.

ALTER TABLE vendor_bills ADD COLUMN IF NOT EXISTS document_type VARCHAR(4)
    NOT NULL DEFAULT 'BILL' CHECK (document_type IN ('BILL', 'CRE', 'DEB'));

ALTER TABLE vendor_bills ADD COLUMN IF NOT EXISTS reversed_bill_id UUID
    REFERENCES vendor_bills(id);

ALTER TABLE vendor_bills ADD COLUMN IF NOT EXISTS reason VARCHAR(500);

CREATE INDEX IF NOT EXISTS idx_vendor_bills_reversed
    ON vendor_bills (reversed_bill_id) WHERE reversed_bill_id IS NOT NULL;

-- Sequence kinds for vendor credit / debit note numbering.
ALTER TABLE invoice_sequences DROP CONSTRAINT IF EXISTS invoice_sequences_kind_check;
ALTER TABLE invoice_sequences ADD CONSTRAINT invoice_sequences_kind_check
    CHECK (kind IN ('INV', 'CRE', 'DEB', 'PAY', 'BILL', 'BPAY', 'WHC', 'BBAT', 'BCRE', 'BDEB', 'LC', 'PR'));  -- keeps every kind allowed before (WHC: withholding certificates); LC: landed costs; PR: requisitions

INSERT INTO invoice_sequences (kind, prefix, year)
SELECT v.kind, v.prefix, 0 FROM (VALUES ('BCRE', 'BCRE'), ('BDEB', 'BDEB')) AS v(kind, prefix)
WHERE NOT EXISTS (SELECT 1 FROM invoice_sequences s WHERE s.kind = v.kind AND s.company_id IS NULL AND s.year = 0);

-- ── 2. Landed costs ─────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS inventory_landed_costs (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            VARCHAR(64),
    state           VARCHAR(10) NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'posted', 'cancel')),
    vendor_bill_id  UUID REFERENCES vendor_bills(id),
    date            DATE NOT NULL DEFAULT CURRENT_DATE,
    allocation_method VARCHAR(20) NOT NULL DEFAULT 'by_value'
                    CHECK (allocation_method IN ('by_value', 'by_weight', 'by_volume', 'by_quantity', 'equal')),
    notes           TEXT,
    amount_total    NUMERIC(20,2) NOT NULL DEFAULT 0,
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    posted_at       TIMESTAMPTZ,
    posted_by       UUID,
    cancelled_at    TIMESTAMPTZ,
    cancel_reason   VARCHAR(500),
    created_by      UUID,
    updated_by      UUID,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_landed_costs_state ON inventory_landed_costs (state);
CREATE INDEX IF NOT EXISTS idx_landed_costs_scope ON inventory_landed_costs (company_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_landed_costs_bill ON inventory_landed_costs (vendor_bill_id) WHERE vendor_bill_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS inventory_landed_cost_lines (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    landed_cost_id  UUID NOT NULL REFERENCES inventory_landed_costs(id) ON DELETE CASCADE,
    sequence        INTEGER NOT NULL DEFAULT 10,
    name            VARCHAR(255) NOT NULL,
    cost_type       VARCHAR(30) NOT NULL DEFAULT 'freight'
                    CHECK (cost_type IN ('freight', 'insurance', 'customs_duty', 'clearing', 'other')),
    amount          NUMERIC(20,2) NOT NULL DEFAULT 0 CHECK (amount >= 0),
    vendor_bill_line_id UUID REFERENCES vendor_bill_lines(id),
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_landed_cost_lines_parent ON inventory_landed_cost_lines (landed_cost_id);

CREATE TABLE IF NOT EXISTS inventory_landed_cost_receipts (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    landed_cost_id  UUID NOT NULL REFERENCES inventory_landed_costs(id) ON DELETE CASCADE,
    transfer_id     UUID NOT NULL,
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_landed_cost_receipts
    ON inventory_landed_cost_receipts (landed_cost_id, transfer_id);

-- Per-move allocation result (the adjustment to the product's valuation layers).
CREATE TABLE IF NOT EXISTS inventory_landed_cost_adjustments (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    landed_cost_id    UUID NOT NULL REFERENCES inventory_landed_costs(id) ON DELETE CASCADE,
    cost_line_id      UUID NOT NULL REFERENCES inventory_landed_cost_lines(id) ON DELETE CASCADE,
    move_id           UUID NOT NULL,
    product_id        UUID NOT NULL REFERENCES products(id),
    original_value    NUMERIC(20,4) NOT NULL DEFAULT 0,
    additional_cost   NUMERIC(20,4) NOT NULL DEFAULT 0,
    new_cost          NUMERIC(20,4) NOT NULL DEFAULT 0,
    company_id        UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id         UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_landed_cost_adj_parent ON inventory_landed_cost_adjustments (landed_cost_id);
CREATE INDEX IF NOT EXISTS idx_landed_cost_adj_move ON inventory_landed_cost_adjustments (move_id);

-- Sequence for landed cost numbers.
INSERT INTO invoice_sequences (kind, prefix, year)
SELECT 'LC', 'LC', 0
WHERE NOT EXISTS (SELECT 1 FROM invoice_sequences s WHERE s.kind = 'LC' AND s.company_id IS NULL AND s.year = 0);

-- (The kind check above already allows 'LC'.)

-- ── 3. Purchase requisitions ────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS purchase_requisitions (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name              VARCHAR(64),
    state             VARCHAR(20) NOT NULL DEFAULT 'draft'
                      CHECK (state IN ('draft', 'to_approve', 'approved', 'rejected', 'done', 'cancel')),
    requester_id      UUID NOT NULL,
    requester_name    VARCHAR(255) NOT NULL,
    department        VARCHAR(100),
    description       TEXT,
    priority          VARCHAR(10) NOT NULL DEFAULT 'normal'
                      CHECK (priority IN ('low', 'normal', 'urgent')),
    required_date     DATE,
    amount_estimated  NUMERIC(20,2) NOT NULL DEFAULT 0,
    currency          VARCHAR(3) NOT NULL DEFAULT 'ETB',
    approval_request_id UUID,
    purchase_order_id UUID,
    notes             TEXT,
    approved_by       UUID,
    approved_at       TIMESTAMPTZ,
    rejected_by       UUID,
    rejected_at       TIMESTAMPTZ,
    reject_reason     VARCHAR(500),
    cancelled_at      TIMESTAMPTZ,
    cancel_reason     VARCHAR(500),
    company_id        UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id         UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by        UUID,
    updated_by        UUID,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_purchase_requisitions_state ON purchase_requisitions (state);
CREATE INDEX IF NOT EXISTS idx_purchase_requisitions_requester ON purchase_requisitions (requester_id);
CREATE INDEX IF NOT EXISTS idx_purchase_requisitions_scope ON purchase_requisitions (company_id, branch_id);

CREATE TABLE IF NOT EXISTS purchase_requisition_lines (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    requisition_id  UUID NOT NULL REFERENCES purchase_requisitions(id) ON DELETE CASCADE,
    sequence        INTEGER NOT NULL DEFAULT 10,
    product_id      UUID REFERENCES products(id),
    name            VARCHAR(500) NOT NULL DEFAULT '',
    quantity        NUMERIC(20,4) NOT NULL DEFAULT 1 CHECK (quantity > 0),
    uom_id          UUID REFERENCES uoms(id),
    estimated_price NUMERIC(20,4) NOT NULL DEFAULT 0 CHECK (estimated_price >= 0),
    notes           VARCHAR(500),
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_purchase_requisition_lines_parent ON purchase_requisition_lines (requisition_id);

-- Sequence for requisition numbers.
INSERT INTO invoice_sequences (kind, prefix, year)
SELECT 'PR', 'PR', 0
WHERE NOT EXISTS (SELECT 1 FROM invoice_sequences s WHERE s.kind = 'PR' AND s.company_id IS NULL AND s.year = 0);

-- (The kind check at the top already allows 'PR'.)

-- Seed a default approval workflow for purchase requisitions (safe: only inserts when missing).
INSERT INTO approval_workflows (workflow_type, name, description, routing_mode, is_active)
SELECT 'purchase_requisition', 'Purchase Requisition Approval', 'Default multi-step approval for purchase requisitions', 'sequential', true
WHERE NOT EXISTS (SELECT 1 FROM approval_workflows WHERE workflow_type = 'purchase_requisition');

-- How much of a posted vendor credit note settled its bill (the rest stays open on the note).
ALTER TABLE vendor_bills ADD COLUMN IF NOT EXISTS amount_credit_applied NUMERIC(20,2) NOT NULL DEFAULT 0;
