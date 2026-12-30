-- Stage 7: Plant Maintenance / CMMS — Equipment registry, preventive & corrective maintenance, spare parts, OEE

-- ── Equipment Registry ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS mrp_equipment (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name             VARCHAR(200) NOT NULL,
    code             VARCHAR(50),
    category         VARCHAR(50) NOT NULL DEFAULT 'machine'
                     CHECK (category IN ('machine','tool','vehicle','instrument','other')),
    work_center_id   UUID REFERENCES mrp_work_centers(id),
    location         VARCHAR(200),
    serial_number    VARCHAR(100),
    manufacturer     VARCHAR(200),
    model            VARCHAR(200),
    purchase_date    DATE,
    warranty_expiry  DATE,
    status           VARCHAR(20) NOT NULL DEFAULT 'operational'
                     CHECK (status IN ('operational','maintenance','broken','retired')),
    criticality      VARCHAR(20) NOT NULL DEFAULT 'medium'
                     CHECK (criticality IN ('low','medium','high','critical')),
    notes            TEXT,
    active           BOOLEAN NOT NULL DEFAULT true,
    company_id       UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id        UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by       UUID,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrp_equipment_wc ON mrp_equipment (work_center_id);
CREATE INDEX IF NOT EXISTS idx_mrp_equipment_status ON mrp_equipment (status);
CREATE INDEX IF NOT EXISTS idx_mrp_equipment_company ON mrp_equipment (company_id);
CREATE INDEX IF NOT EXISTS idx_mrp_equipment_branch ON mrp_equipment (branch_id);

-- ── Maintenance Requests (corrective / work orders) ────────────────────────
CREATE TABLE IF NOT EXISTS mrp_maintenance_requests (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name             VARCHAR(30) NOT NULL,
    equipment_id     UUID NOT NULL REFERENCES mrp_equipment(id),
    request_type     VARCHAR(20) NOT NULL DEFAULT 'corrective'
                     CHECK (request_type IN ('corrective','preventive','predictive')),
    priority         VARCHAR(20) NOT NULL DEFAULT 'medium'
                     CHECK (priority IN ('low','medium','high','critical')),
    state            VARCHAR(20) NOT NULL DEFAULT 'draft'
                     CHECK (state IN ('draft','open','in_progress','done','cancelled')),
    description      TEXT NOT NULL,
    cause            TEXT,
    resolution       TEXT,
    reported_by      UUID NOT NULL,
    assigned_to      UUID,
    scheduled_date   DATE,
    started_at       TIMESTAMPTZ,
    completed_at     TIMESTAMPTZ,
    duration_minutes INT,
    cost             NUMERIC(14,2) DEFAULT 0,
    downtime_minutes INT DEFAULT 0,
    company_id       UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id        UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by       UUID,
    updated_by       UUID,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrp_maint_equipment ON mrp_maintenance_requests (equipment_id);
CREATE INDEX IF NOT EXISTS idx_mrp_maint_state ON mrp_maintenance_requests (state);
CREATE INDEX IF NOT EXISTS idx_mrp_maint_type ON mrp_maintenance_requests (request_type);
CREATE INDEX IF NOT EXISTS idx_mrp_maint_company ON mrp_maintenance_requests (company_id);
CREATE INDEX IF NOT EXISTS idx_mrp_maint_branch ON mrp_maintenance_requests (branch_id);

-- ── Preventive Maintenance Schedules ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS mrp_preventive_schedules (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name             VARCHAR(200) NOT NULL,
    equipment_id     UUID NOT NULL REFERENCES mrp_equipment(id),
    frequency_days   INT NOT NULL DEFAULT 30,
    frequency_hours  INT,
    last_performed   DATE,
    next_due         DATE,
    instructions     TEXT,
    active           BOOLEAN NOT NULL DEFAULT true,
    company_id       UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id        UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by       UUID,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrp_prev_sched_equipment ON mrp_preventive_schedules (equipment_id);
CREATE INDEX IF NOT EXISTS idx_mrp_prev_sched_next ON mrp_preventive_schedules (next_due);
CREATE INDEX IF NOT EXISTS idx_mrp_prev_sched_company ON mrp_preventive_schedules (company_id);
CREATE INDEX IF NOT EXISTS idx_mrp_prev_sched_branch ON mrp_preventive_schedules (branch_id);

-- ── Spare Parts Inventory (links equipment to products) ─────────────────────
CREATE TABLE IF NOT EXISTS mrp_spare_parts (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    equipment_id     UUID NOT NULL REFERENCES mrp_equipment(id),
    product_id       UUID NOT NULL REFERENCES products(id),
    min_quantity     NUMERIC(14,4) DEFAULT 1,
    notes            TEXT,
    company_id       UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id        UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrp_spare_equipment ON mrp_spare_parts (equipment_id);
CREATE INDEX IF NOT EXISTS idx_mrp_spare_product ON mrp_spare_parts (product_id);
CREATE INDEX IF NOT EXISTS idx_mrp_spare_company ON mrp_spare_parts (company_id);
CREATE INDEX IF NOT EXISTS idx_mrp_spare_branch ON mrp_spare_parts (branch_id);

-- ── OEE Snapshots (Overall Equipment Effectiveness) ─────────────────────────
CREATE TABLE IF NOT EXISTS mrp_oee_snapshots (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    equipment_id     UUID NOT NULL REFERENCES mrp_equipment(id),
    snapshot_date    DATE NOT NULL,
    availability     NUMERIC(6,4) NOT NULL DEFAULT 0,
    performance      NUMERIC(6,4) NOT NULL DEFAULT 0,
    quality_rate     NUMERIC(6,4) NOT NULL DEFAULT 0,
    oee              NUMERIC(6,4) GENERATED ALWAYS AS (availability * performance * quality_rate) STORED,
    planned_time_min INT NOT NULL DEFAULT 0,
    actual_run_min   INT NOT NULL DEFAULT 0,
    total_produced   INT NOT NULL DEFAULT 0,
    good_produced    INT NOT NULL DEFAULT 0,
    notes            TEXT,
    company_id       UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id        UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrp_oee_equipment ON mrp_oee_snapshots (equipment_id);
CREATE INDEX IF NOT EXISTS idx_mrp_oee_date ON mrp_oee_snapshots (snapshot_date);
CREATE INDEX IF NOT EXISTS idx_mrp_oee_company ON mrp_oee_snapshots (company_id);
CREATE INDEX IF NOT EXISTS idx_mrp_oee_branch ON mrp_oee_snapshots (branch_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_mrp_oee_unique ON mrp_oee_snapshots (equipment_id, snapshot_date);
