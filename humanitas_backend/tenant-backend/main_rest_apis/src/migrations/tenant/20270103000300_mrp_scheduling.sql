-- ==============================================================================
-- Migration: 20270103000300_mrp_scheduling.sql
-- Stage 3: Finite-capacity scheduling tables.
-- ==============================================================================

-- ── Work center calendars (shift-based availability) ────────────────────
CREATE TABLE IF NOT EXISTS mrp_work_center_calendars (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    work_center_id  UUID NOT NULL REFERENCES mrp_work_centers(id) ON DELETE CASCADE,
    day_of_week     SMALLINT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
    start_time      TIME NOT NULL DEFAULT '08:00',
    end_time        TIME NOT NULL DEFAULT '17:00',
    capacity_pct    NUMERIC(5,2) NOT NULL DEFAULT 100 CHECK (capacity_pct BETWEEN 0 AND 200),
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_mrp_wc_calendar
    ON mrp_work_center_calendars (work_center_id, day_of_week);
CREATE INDEX IF NOT EXISTS idx_mrp_wc_calendars_company ON mrp_work_center_calendars (company_id);

-- ── Scheduled operations (Gantt chart data) ─────────────────────────────
CREATE TABLE IF NOT EXISTS mrp_scheduled_operations (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    work_order_id   UUID NOT NULL REFERENCES mrp_work_orders(id) ON DELETE CASCADE,
    mo_id           UUID NOT NULL REFERENCES mrp_manufacturing_orders(id) ON DELETE CASCADE,
    work_center_id  UUID NOT NULL REFERENCES mrp_work_centers(id) ON DELETE CASCADE,
    scheduled_start TIMESTAMPTZ NOT NULL,
    scheduled_end   TIMESTAMPTZ NOT NULL,
    duration_minutes NUMERIC(10,2) NOT NULL DEFAULT 0,
    locked          BOOLEAN NOT NULL DEFAULT false,
    color           VARCHAR(10),
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrp_sched_ops_wo ON mrp_scheduled_operations (work_order_id);
CREATE INDEX IF NOT EXISTS idx_mrp_sched_ops_mo ON mrp_scheduled_operations (mo_id);
CREATE INDEX IF NOT EXISTS idx_mrp_sched_ops_wc ON mrp_scheduled_operations (work_center_id);
CREATE INDEX IF NOT EXISTS idx_mrp_sched_ops_range ON mrp_scheduled_operations (scheduled_start, scheduled_end);
CREATE INDEX IF NOT EXISTS idx_mrp_sched_ops_company ON mrp_scheduled_operations (company_id);
CREATE INDEX IF NOT EXISTS idx_mrp_sched_ops_branch ON mrp_scheduled_operations (branch_id);

-- ── Work center blocks (holidays, maintenance windows) ──────────────────
CREATE TABLE IF NOT EXISTS mrp_work_center_blocks (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    work_center_id  UUID NOT NULL REFERENCES mrp_work_centers(id) ON DELETE CASCADE,
    block_start     TIMESTAMPTZ NOT NULL,
    block_end       TIMESTAMPTZ NOT NULL,
    reason          VARCHAR(200),
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrp_wc_blocks_wc ON mrp_work_center_blocks (work_center_id);
CREATE INDEX IF NOT EXISTS idx_mrp_wc_blocks_range ON mrp_work_center_blocks (block_start, block_end);
CREATE INDEX IF NOT EXISTS idx_mrp_wc_blocks_company ON mrp_work_center_blocks (company_id);
