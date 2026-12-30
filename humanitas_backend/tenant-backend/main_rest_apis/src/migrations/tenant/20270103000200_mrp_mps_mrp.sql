-- ==============================================================================
-- Migration: 20270103000200_mrp_mps_mrp.sql
-- Stage 2: Master Production Schedule (MPS), MRP run tables, planned orders.
-- ==============================================================================

-- ── Demand forecasts ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS mrp_demand_forecasts (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id      UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    period_start    DATE NOT NULL,
    period_end      DATE NOT NULL,
    forecast_qty    NUMERIC(20,4) NOT NULL DEFAULT 0 CHECK (forecast_qty >= 0),
    source          VARCHAR(30) NOT NULL DEFAULT 'manual'
                    CHECK (source IN ('manual', 'sales_history', 'sales_orders')),
    notes           TEXT,
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by      UUID,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrp_demand_forecasts_product ON mrp_demand_forecasts (product_id);
CREATE INDEX IF NOT EXISTS idx_mrp_demand_forecasts_period ON mrp_demand_forecasts (period_start, period_end);
CREATE INDEX IF NOT EXISTS idx_mrp_demand_forecasts_company ON mrp_demand_forecasts (company_id);
CREATE INDEX IF NOT EXISTS idx_mrp_demand_forecasts_branch ON mrp_demand_forecasts (branch_id);

-- ── MPS lines (master production schedule) ──────────────────────────────────
CREATE TABLE IF NOT EXISTS mrp_mps_lines (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id      UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    period_start    DATE NOT NULL,
    period_end      DATE NOT NULL,
    forecast_qty    NUMERIC(20,4) NOT NULL DEFAULT 0,
    confirmed_demand NUMERIC(20,4) NOT NULL DEFAULT 0,
    safety_stock    NUMERIC(20,4) NOT NULL DEFAULT 0,
    on_hand         NUMERIC(20,4) NOT NULL DEFAULT 0,
    scheduled_receipts NUMERIC(20,4) NOT NULL DEFAULT 0,
    planned_production NUMERIC(20,4) NOT NULL DEFAULT 0,
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_mrp_mps_line
    ON mrp_mps_lines (product_id, period_start, COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid));
CREATE INDEX IF NOT EXISTS idx_mrp_mps_lines_period ON mrp_mps_lines (period_start);
CREATE INDEX IF NOT EXISTS idx_mrp_mps_lines_company ON mrp_mps_lines (company_id);
CREATE INDEX IF NOT EXISTS idx_mrp_mps_lines_branch ON mrp_mps_lines (branch_id);

-- ── MRP run log ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS mrp_run_log (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    run_type        VARCHAR(20) NOT NULL DEFAULT 'full'
                    CHECK (run_type IN ('full', 'product', 'incremental')),
    status          VARCHAR(20) NOT NULL DEFAULT 'running'
                    CHECK (status IN ('running', 'completed', 'failed')),
    parameters      JSONB NOT NULL DEFAULT '{}',
    result_summary  JSONB,
    started_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at     TIMESTAMPTZ,
    triggered_by    UUID,
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_mrp_run_log_status ON mrp_run_log (status);
CREATE INDEX IF NOT EXISTS idx_mrp_run_log_company ON mrp_run_log (company_id);

-- ── Planned orders (MRP output) ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS mrp_planned_orders (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    run_id          UUID REFERENCES mrp_run_log(id) ON DELETE CASCADE,
    order_type      VARCHAR(20) NOT NULL
                    CHECK (order_type IN ('manufacture', 'purchase')),
    product_id      UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    product_name    VARCHAR(200) NOT NULL,
    quantity        NUMERIC(20,4) NOT NULL CHECK (quantity > 0),
    start_date      DATE,
    due_date        DATE NOT NULL,
    lead_days       INTEGER NOT NULL DEFAULT 0,
    bom_id          UUID REFERENCES mrp_boms(id) ON DELETE SET NULL,
    vendor_id       UUID,
    source_demand   VARCHAR(100),
    status          VARCHAR(20) NOT NULL DEFAULT 'planned'
                    CHECK (status IN ('planned', 'firmed', 'released', 'cancelled')),
    released_mo_id  UUID REFERENCES mrp_manufacturing_orders(id) ON DELETE SET NULL,
    released_po_id  UUID,
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrp_planned_orders_run ON mrp_planned_orders (run_id);
CREATE INDEX IF NOT EXISTS idx_mrp_planned_orders_product ON mrp_planned_orders (product_id);
CREATE INDEX IF NOT EXISTS idx_mrp_planned_orders_status ON mrp_planned_orders (status);
CREATE INDEX IF NOT EXISTS idx_mrp_planned_orders_type ON mrp_planned_orders (order_type);
CREATE INDEX IF NOT EXISTS idx_mrp_planned_orders_due ON mrp_planned_orders (due_date);
CREATE INDEX IF NOT EXISTS idx_mrp_planned_orders_company ON mrp_planned_orders (company_id);
CREATE INDEX IF NOT EXISTS idx_mrp_planned_orders_branch ON mrp_planned_orders (branch_id);
