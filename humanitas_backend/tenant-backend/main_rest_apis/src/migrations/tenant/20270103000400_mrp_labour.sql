-- ==============================================================================
-- Migration: 20270103000400_mrp_labour.sql
-- Stage 4: Labour time tracking per operator per work order.
-- ==============================================================================

-- ── Time entries (clock in / clock out per operator per work order) ──────
CREATE TABLE IF NOT EXISTS mrp_labour_entries (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    work_order_id   UUID NOT NULL REFERENCES mrp_work_orders(id) ON DELETE CASCADE,
    mo_id           UUID NOT NULL REFERENCES mrp_manufacturing_orders(id) ON DELETE CASCADE,
    work_center_id  UUID NOT NULL REFERENCES mrp_work_centers(id) ON DELETE CASCADE,
    operator_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    clock_in        TIMESTAMPTZ NOT NULL,
    clock_out       TIMESTAMPTZ,
    duration_minutes NUMERIC(10,2) GENERATED ALWAYS AS (
        CASE WHEN clock_out IS NOT NULL
             THEN EXTRACT(EPOCH FROM (clock_out - clock_in)) / 60.0
             ELSE NULL END
    ) STORED,
    hourly_rate     NUMERIC(10,2) NOT NULL DEFAULT 0,
    labour_cost     NUMERIC(12,2) GENERATED ALWAYS AS (
        CASE WHEN clock_out IS NOT NULL
             THEN ROUND(EXTRACT(EPOCH FROM (clock_out - clock_in)) / 3600.0 * hourly_rate, 2)
             ELSE NULL END
    ) STORED,
    notes           VARCHAR(1000),
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mrp_labour_wo ON mrp_labour_entries (work_order_id);
CREATE INDEX IF NOT EXISTS idx_mrp_labour_mo ON mrp_labour_entries (mo_id);
CREATE INDEX IF NOT EXISTS idx_mrp_labour_operator ON mrp_labour_entries (operator_id);
CREATE INDEX IF NOT EXISTS idx_mrp_labour_clock ON mrp_labour_entries (clock_in, clock_out);
CREATE INDEX IF NOT EXISTS idx_mrp_labour_company ON mrp_labour_entries (company_id);
CREATE INDEX IF NOT EXISTS idx_mrp_labour_branch ON mrp_labour_entries (branch_id);

-- ── Payroll summary view (per operator per period) ──────────────────────
CREATE OR REPLACE VIEW mrp_labour_summary AS
SELECT
    le.operator_id,
    le.company_id,
    le.branch_id,
    u.first_name || ' ' || u.last_name AS operator_name,
    DATE_TRUNC('month', le.clock_in) AS period_month,
    COUNT(*) AS entry_count,
    COALESCE(SUM(le.duration_minutes), 0) AS total_minutes,
    COALESCE(SUM(le.labour_cost), 0) AS total_cost
FROM mrp_labour_entries le
JOIN users u ON u.id = le.operator_id
WHERE le.clock_out IS NOT NULL
GROUP BY le.operator_id, le.company_id, le.branch_id, u.first_name, u.last_name, DATE_TRUNC('month', le.clock_in);
