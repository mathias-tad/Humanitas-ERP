-- Stage 6: Advanced Quality — Non-conformance, CAPA, AQL sampling, SPC, batch genealogy

-- ── Non-Conformance Reports ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS mrp_non_conformances (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name             VARCHAR(30) NOT NULL,
    nc_type          VARCHAR(20) NOT NULL DEFAULT 'internal'
                     CHECK (nc_type IN ('internal','supplier','customer')),
    state            VARCHAR(20) NOT NULL DEFAULT 'draft'
                     CHECK (state IN ('draft','open','investigating','resolved','closed','cancelled')),
    severity         VARCHAR(20) NOT NULL DEFAULT 'minor'
                     CHECK (severity IN ('minor','major','critical')),
    product_id       UUID REFERENCES products(id),
    mo_id            UUID REFERENCES mrp_manufacturing_orders(id),
    work_order_id    UUID REFERENCES mrp_work_orders(id),
    lot_id           UUID,
    quantity_affected NUMERIC(20,4) NOT NULL DEFAULT 0,
    description      TEXT NOT NULL,
    root_cause       TEXT,
    corrective_action TEXT,
    disposition      VARCHAR(30)
                     CHECK (disposition IN ('use_as_is','rework','scrap','return_to_vendor','concession')),
    reported_by      UUID NOT NULL,
    assigned_to      UUID,
    reported_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    resolved_at      TIMESTAMPTZ,
    closed_at        TIMESTAMPTZ,
    company_id       UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id        UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by       UUID,
    updated_by       UUID,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrp_nc_state ON mrp_non_conformances (state);
CREATE INDEX IF NOT EXISTS idx_mrp_nc_product ON mrp_non_conformances (product_id);
CREATE INDEX IF NOT EXISTS idx_mrp_nc_mo ON mrp_non_conformances (mo_id);
CREATE INDEX IF NOT EXISTS idx_mrp_nc_company ON mrp_non_conformances (company_id);
CREATE INDEX IF NOT EXISTS idx_mrp_nc_branch ON mrp_non_conformances (branch_id);

-- ── CAPA (Corrective and Preventive Actions) ───────────────────────────────
CREATE TABLE IF NOT EXISTS mrp_capa (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name             VARCHAR(30) NOT NULL,
    capa_type        VARCHAR(20) NOT NULL DEFAULT 'corrective'
                     CHECK (capa_type IN ('corrective','preventive')),
    state            VARCHAR(20) NOT NULL DEFAULT 'draft'
                     CHECK (state IN ('draft','open','in_progress','verification','closed','cancelled')),
    priority         VARCHAR(20) NOT NULL DEFAULT 'medium'
                     CHECK (priority IN ('low','medium','high','critical')),
    nc_id            UUID REFERENCES mrp_non_conformances(id),
    description      TEXT NOT NULL,
    action_plan      TEXT,
    verification_notes TEXT,
    assigned_to      UUID,
    due_date         DATE,
    completed_at     TIMESTAMPTZ,
    verified_at      TIMESTAMPTZ,
    verified_by      UUID,
    company_id       UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id        UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by       UUID,
    updated_by       UUID,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrp_capa_state ON mrp_capa (state);
CREATE INDEX IF NOT EXISTS idx_mrp_capa_nc ON mrp_capa (nc_id);
CREATE INDEX IF NOT EXISTS idx_mrp_capa_company ON mrp_capa (company_id);
CREATE INDEX IF NOT EXISTS idx_mrp_capa_branch ON mrp_capa (branch_id);

-- ── AQL Sampling Plans ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS mrp_aql_plans (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name             VARCHAR(200) NOT NULL,
    inspection_level VARCHAR(10) NOT NULL DEFAULT 'II'
                     CHECK (inspection_level IN ('S1','S2','S3','S4','I','II','III')),
    aql_value        NUMERIC(6,2) NOT NULL DEFAULT 2.5,
    product_id       UUID REFERENCES products(id),
    active           BOOLEAN NOT NULL DEFAULT true,
    notes            TEXT,
    company_id       UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id        UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by       UUID,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrp_aql_product ON mrp_aql_plans (product_id);
CREATE INDEX IF NOT EXISTS idx_mrp_aql_company ON mrp_aql_plans (company_id);
CREATE INDEX IF NOT EXISTS idx_mrp_aql_branch ON mrp_aql_plans (branch_id);

-- ── SPC Measurements (Statistical Process Control data points) ──────────────
CREATE TABLE IF NOT EXISTS mrp_spc_measurements (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    control_point_id UUID NOT NULL REFERENCES mrp_quality_control_points(id),
    mo_id            UUID REFERENCES mrp_manufacturing_orders(id),
    work_order_id    UUID REFERENCES mrp_work_orders(id),
    lot_id           UUID,
    sample_number    INT NOT NULL DEFAULT 1,
    measured_value   NUMERIC(14,4) NOT NULL,
    measured_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    measured_by      UUID,
    company_id       UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id        UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrp_spc_cp ON mrp_spc_measurements (control_point_id);
CREATE INDEX IF NOT EXISTS idx_mrp_spc_mo ON mrp_spc_measurements (mo_id);
CREATE INDEX IF NOT EXISTS idx_mrp_spc_measured_at ON mrp_spc_measurements (measured_at);
CREATE INDEX IF NOT EXISTS idx_mrp_spc_company ON mrp_spc_measurements (company_id);
CREATE INDEX IF NOT EXISTS idx_mrp_spc_branch ON mrp_spc_measurements (branch_id);

-- ── Batch Genealogy (lot traceability: upstream/downstream links) ──────────
CREATE TABLE IF NOT EXISTS mrp_batch_genealogy (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    parent_lot_id    UUID NOT NULL,
    child_lot_id     UUID NOT NULL,
    mo_id            UUID REFERENCES mrp_manufacturing_orders(id),
    link_type        VARCHAR(20) NOT NULL DEFAULT 'consumed'
                     CHECK (link_type IN ('consumed','produced','transferred','split','merged')),
    quantity         NUMERIC(20,4),
    linked_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    company_id       UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id        UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrp_genealogy_parent ON mrp_batch_genealogy (parent_lot_id);
CREATE INDEX IF NOT EXISTS idx_mrp_genealogy_child ON mrp_batch_genealogy (child_lot_id);
CREATE INDEX IF NOT EXISTS idx_mrp_genealogy_mo ON mrp_batch_genealogy (mo_id);
CREATE INDEX IF NOT EXISTS idx_mrp_genealogy_company ON mrp_batch_genealogy (company_id);
CREATE INDEX IF NOT EXISTS idx_mrp_genealogy_branch ON mrp_batch_genealogy (branch_id);
