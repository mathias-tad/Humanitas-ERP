-- ==============================================================================
-- Migration: 20270103000500_mrp_subcontracting.sql
-- Stage 5: Subcontracting (send components to vendor, receive finished goods).
-- ==============================================================================

-- ── Subcontracting orders ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS mrp_subcontracting_orders (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            VARCHAR(60) NOT NULL,
    state           VARCHAR(20) NOT NULL DEFAULT 'draft'
                    CHECK (state IN ('draft', 'sent', 'received', 'done', 'cancelled')),
    mo_id           UUID REFERENCES mrp_manufacturing_orders(id) ON DELETE SET NULL,
    bom_id          UUID NOT NULL REFERENCES mrp_boms(id) ON DELETE RESTRICT,
    product_id      UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
    vendor_id       UUID NOT NULL REFERENCES contacts(id) ON DELETE RESTRICT,
    quantity        NUMERIC(20,4) NOT NULL CHECK (quantity > 0),
    quantity_received NUMERIC(20,4) NOT NULL DEFAULT 0,
    unit_cost       NUMERIC(20,4) NOT NULL DEFAULT 0,
    total_cost      NUMERIC(20,4) GENERATED ALWAYS AS (quantity * unit_cost) STORED,
    date_planned    DATE,
    date_sent       TIMESTAMPTZ,
    date_received   TIMESTAMPTZ,
    send_transfer_id    UUID,
    receive_transfer_id UUID,
    origin          VARCHAR(200),
    notes           VARCHAR(5000),
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by      UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_by      UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mrp_subcon_state ON mrp_subcontracting_orders (state);
CREATE INDEX IF NOT EXISTS idx_mrp_subcon_vendor ON mrp_subcontracting_orders (vendor_id);
CREATE INDEX IF NOT EXISTS idx_mrp_subcon_product ON mrp_subcontracting_orders (product_id);
CREATE INDEX IF NOT EXISTS idx_mrp_subcon_mo ON mrp_subcontracting_orders (mo_id);
CREATE INDEX IF NOT EXISTS idx_mrp_subcon_company ON mrp_subcontracting_orders (company_id);
CREATE INDEX IF NOT EXISTS idx_mrp_subcon_branch ON mrp_subcontracting_orders (branch_id);

-- ── Subcontracting component lines (what gets sent to vendor) ───────────
CREATE TABLE IF NOT EXISTS mrp_subcontracting_lines (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id        UUID NOT NULL REFERENCES mrp_subcontracting_orders(id) ON DELETE CASCADE,
    product_id      UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
    quantity_planned NUMERIC(20,4) NOT NULL CHECK (quantity_planned > 0),
    quantity_sent   NUMERIC(20,4) NOT NULL DEFAULT 0,
    uom_id          UUID,
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mrp_subcon_lines_order ON mrp_subcontracting_lines (order_id);
