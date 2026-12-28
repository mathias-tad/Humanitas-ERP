-- ==============================================================================
-- Migration: 20270101000100_manufacturing_core.sql
-- Manufacturing (MRP) module tables (featureslist §38, AGENTS.md rule 30).
-- Depends: products, inventory (module manifest). Idempotent.
-- ==============================================================================

-- ── Work Centers ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS mrp_work_centers (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            VARCHAR(200) NOT NULL,
    code            VARCHAR(30),
    active          BOOLEAN NOT NULL DEFAULT true,
    capacity        NUMERIC(10,2) NOT NULL DEFAULT 1,
    time_efficiency NUMERIC(5,2) NOT NULL DEFAULT 100,
    oee_target      NUMERIC(5,2) NOT NULL DEFAULT 90,
    cost_per_hour   NUMERIC(14,2) NOT NULL DEFAULT 0,
    setup_time      NUMERIC(10,2) NOT NULL DEFAULT 0,
    cleanup_time    NUMERIC(10,2) NOT NULL DEFAULT 0,
    description     TEXT,
    color           VARCHAR(10),
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by      UUID,
    updated_by      UUID,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrp_work_centers_company_id ON mrp_work_centers (company_id);
CREATE INDEX IF NOT EXISTS idx_mrp_work_centers_branch_id ON mrp_work_centers (branch_id);
CREATE INDEX IF NOT EXISTS idx_mrp_work_centers_active ON mrp_work_centers (active) WHERE active = true;

-- ── Bills of Materials ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS mrp_boms (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id      UUID NOT NULL REFERENCES products(id),
    reference       VARCHAR(60),
    bom_type        VARCHAR(20) NOT NULL DEFAULT 'normal'
                    CHECK (bom_type IN ('normal','kit','phantom','subcontracting')),
    quantity        NUMERIC(14,4) NOT NULL DEFAULT 1,
    uom_id          UUID REFERENCES uoms(id),
    active          BOOLEAN NOT NULL DEFAULT true,
    is_current      BOOLEAN NOT NULL DEFAULT true,
    version         INT NOT NULL DEFAULT 1,
    effective_from  DATE,
    effective_to    DATE,
    notes           TEXT,
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by      UUID,
    updated_by      UUID,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrp_boms_product_id ON mrp_boms (product_id);
CREATE INDEX IF NOT EXISTS idx_mrp_boms_company_id ON mrp_boms (company_id);
CREATE INDEX IF NOT EXISTS idx_mrp_boms_branch_id ON mrp_boms (branch_id);
CREATE INDEX IF NOT EXISTS idx_mrp_boms_active ON mrp_boms (active) WHERE active = true;

-- ── BoM Lines (components) ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS mrp_bom_lines (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bom_id          UUID NOT NULL REFERENCES mrp_boms(id) ON DELETE CASCADE,
    product_id      UUID NOT NULL REFERENCES products(id),
    quantity        NUMERIC(14,4) NOT NULL DEFAULT 1,
    uom_id          UUID REFERENCES uoms(id),
    line_type       VARCHAR(20) NOT NULL DEFAULT 'component'
                    CHECK (line_type IN ('component','byproduct')),
    scrap_rate      NUMERIC(5,2) NOT NULL DEFAULT 0,
    cost_share      NUMERIC(5,2) NOT NULL DEFAULT 0,
    sequence        INT NOT NULL DEFAULT 10,
    operation_id    UUID,
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrp_bom_lines_bom_id ON mrp_bom_lines (bom_id);
CREATE INDEX IF NOT EXISTS idx_mrp_bom_lines_product_id ON mrp_bom_lines (product_id);
CREATE INDEX IF NOT EXISTS idx_mrp_bom_lines_company_id ON mrp_bom_lines (company_id);
CREATE INDEX IF NOT EXISTS idx_mrp_bom_lines_branch_id ON mrp_bom_lines (branch_id);

-- ── BoM Operations (routing) ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS mrp_bom_operations (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bom_id          UUID NOT NULL REFERENCES mrp_boms(id) ON DELETE CASCADE,
    work_center_id  UUID NOT NULL REFERENCES mrp_work_centers(id),
    name            VARCHAR(200) NOT NULL,
    sequence        INT NOT NULL DEFAULT 10,
    duration        NUMERIC(10,2) NOT NULL DEFAULT 0,
    duration_per_unit NUMERIC(10,2) NOT NULL DEFAULT 0,
    description     TEXT,
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrp_bom_operations_bom_id ON mrp_bom_operations (bom_id);
CREATE INDEX IF NOT EXISTS idx_mrp_bom_operations_work_center_id ON mrp_bom_operations (work_center_id);
CREATE INDEX IF NOT EXISTS idx_mrp_bom_operations_company_id ON mrp_bom_operations (company_id);
CREATE INDEX IF NOT EXISTS idx_mrp_bom_operations_branch_id ON mrp_bom_operations (branch_id);

-- ── Manufacturing Orders ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS mrp_manufacturing_orders (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name              VARCHAR(60) NOT NULL,
    state             VARCHAR(20) NOT NULL DEFAULT 'draft'
                      CHECK (state IN ('draft','confirmed','progress','done','cancelled')),
    product_id        UUID NOT NULL REFERENCES products(id),
    bom_id            UUID REFERENCES mrp_boms(id),
    quantity          NUMERIC(14,4) NOT NULL DEFAULT 1,
    quantity_produced NUMERIC(14,4) NOT NULL DEFAULT 0,
    uom_id            UUID REFERENCES uoms(id),
    date_planned      TIMESTAMPTZ,
    date_start        TIMESTAMPTZ,
    date_finished     TIMESTAMPTZ,
    date_deadline     TIMESTAMPTZ,
    priority          VARCHAR(10) NOT NULL DEFAULT 'normal'
                      CHECK (priority IN ('low','normal','high','urgent')),
    origin            VARCHAR(200),
    source_model      VARCHAR(60),
    source_id         UUID,
    lot_id            UUID,
    location_src_id   UUID,
    location_dest_id  UUID,
    notes             TEXT,
    company_id        UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id         UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by        UUID,
    updated_by        UUID,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrp_manufacturing_orders_state ON mrp_manufacturing_orders (state);
CREATE INDEX IF NOT EXISTS idx_mrp_manufacturing_orders_product_id ON mrp_manufacturing_orders (product_id);
CREATE INDEX IF NOT EXISTS idx_mrp_manufacturing_orders_bom_id ON mrp_manufacturing_orders (bom_id);
CREATE INDEX IF NOT EXISTS idx_mrp_manufacturing_orders_company_id ON mrp_manufacturing_orders (company_id);
CREATE INDEX IF NOT EXISTS idx_mrp_manufacturing_orders_branch_id ON mrp_manufacturing_orders (branch_id);
CREATE INDEX IF NOT EXISTS idx_mrp_manufacturing_orders_date_planned ON mrp_manufacturing_orders (date_planned);
CREATE UNIQUE INDEX IF NOT EXISTS uq_mrp_manufacturing_orders_company_name
    ON mrp_manufacturing_orders (company_id, name);

-- ── MO Consume Lines (raw materials consumed) ────────────────────────────────
CREATE TABLE IF NOT EXISTS mrp_consume_lines (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    mo_id             UUID NOT NULL REFERENCES mrp_manufacturing_orders(id) ON DELETE CASCADE,
    product_id        UUID NOT NULL REFERENCES products(id),
    bom_line_id       UUID REFERENCES mrp_bom_lines(id),
    quantity_planned  NUMERIC(14,4) NOT NULL DEFAULT 0,
    quantity_consumed NUMERIC(14,4) NOT NULL DEFAULT 0,
    uom_id            UUID REFERENCES uoms(id),
    lot_id            UUID,
    cost_per_unit     NUMERIC(14,4) NOT NULL DEFAULT 0,
    transfer_id       UUID,
    state             VARCHAR(20) NOT NULL DEFAULT 'draft'
                      CHECK (state IN ('draft','assigned','done')),
    company_id        UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id         UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrp_consume_lines_mo_id ON mrp_consume_lines (mo_id);
CREATE INDEX IF NOT EXISTS idx_mrp_consume_lines_product_id ON mrp_consume_lines (product_id);
CREATE INDEX IF NOT EXISTS idx_mrp_consume_lines_company_id ON mrp_consume_lines (company_id);
CREATE INDEX IF NOT EXISTS idx_mrp_consume_lines_branch_id ON mrp_consume_lines (branch_id);

-- ── MO Produce Lines (finished goods produced) ──────────────────────────────
CREATE TABLE IF NOT EXISTS mrp_produce_lines (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    mo_id             UUID NOT NULL REFERENCES mrp_manufacturing_orders(id) ON DELETE CASCADE,
    product_id        UUID NOT NULL REFERENCES products(id),
    quantity          NUMERIC(14,4) NOT NULL DEFAULT 0,
    uom_id            UUID REFERENCES uoms(id),
    lot_id            UUID,
    is_byproduct      BOOLEAN NOT NULL DEFAULT false,
    transfer_id       UUID,
    company_id        UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id         UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrp_produce_lines_mo_id ON mrp_produce_lines (mo_id);
CREATE INDEX IF NOT EXISTS idx_mrp_produce_lines_company_id ON mrp_produce_lines (company_id);
CREATE INDEX IF NOT EXISTS idx_mrp_produce_lines_branch_id ON mrp_produce_lines (branch_id);

-- ── Work Orders ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS mrp_work_orders (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    mo_id            UUID NOT NULL REFERENCES mrp_manufacturing_orders(id) ON DELETE CASCADE,
    operation_id     UUID REFERENCES mrp_bom_operations(id),
    work_center_id   UUID NOT NULL REFERENCES mrp_work_centers(id),
    name             VARCHAR(200) NOT NULL,
    sequence         INT NOT NULL DEFAULT 10,
    state            VARCHAR(20) NOT NULL DEFAULT 'pending'
                     CHECK (state IN ('pending','ready','progress','done','cancelled')),
    duration_expected NUMERIC(10,2) NOT NULL DEFAULT 0,
    duration_actual   NUMERIC(10,2) NOT NULL DEFAULT 0,
    date_start       TIMESTAMPTZ,
    date_finished    TIMESTAMPTZ,
    operator_id      UUID,
    notes            TEXT,
    company_id       UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id        UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrp_work_orders_mo_id ON mrp_work_orders (mo_id);
CREATE INDEX IF NOT EXISTS idx_mrp_work_orders_work_center_id ON mrp_work_orders (work_center_id);
CREATE INDEX IF NOT EXISTS idx_mrp_work_orders_state ON mrp_work_orders (state);
CREATE INDEX IF NOT EXISTS idx_mrp_work_orders_company_id ON mrp_work_orders (company_id);
CREATE INDEX IF NOT EXISTS idx_mrp_work_orders_branch_id ON mrp_work_orders (branch_id);

-- ── Work Order Time Logs ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS mrp_work_order_time_logs (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    work_order_id    UUID NOT NULL REFERENCES mrp_work_orders(id) ON DELETE CASCADE,
    operator_id      UUID,
    date_start       TIMESTAMPTZ NOT NULL DEFAULT now(),
    date_end         TIMESTAMPTZ,
    duration_minutes NUMERIC(10,2) NOT NULL DEFAULT 0,
    company_id       UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id        UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrp_work_order_time_logs_work_order_id ON mrp_work_order_time_logs (work_order_id);
CREATE INDEX IF NOT EXISTS idx_mrp_work_order_time_logs_company_id ON mrp_work_order_time_logs (company_id);
CREATE INDEX IF NOT EXISTS idx_mrp_work_order_time_logs_branch_id ON mrp_work_order_time_logs (branch_id);

-- ── Scrap Orders ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS mrp_scrap_orders (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    mo_id           UUID REFERENCES mrp_manufacturing_orders(id),
    product_id      UUID NOT NULL REFERENCES products(id),
    quantity        NUMERIC(14,4) NOT NULL DEFAULT 0,
    uom_id          UUID REFERENCES uoms(id),
    lot_id          UUID,
    reason          TEXT,
    location_id     UUID,
    scrap_location_id UUID,
    transfer_id     UUID,
    state           VARCHAR(20) NOT NULL DEFAULT 'draft'
                    CHECK (state IN ('draft','done')),
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by      UUID,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrp_scrap_orders_mo_id ON mrp_scrap_orders (mo_id);
CREATE INDEX IF NOT EXISTS idx_mrp_scrap_orders_company_id ON mrp_scrap_orders (company_id);
CREATE INDEX IF NOT EXISTS idx_mrp_scrap_orders_branch_id ON mrp_scrap_orders (branch_id);

-- ── Unbuild Orders ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS mrp_unbuild_orders (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    mo_id           UUID REFERENCES mrp_manufacturing_orders(id),
    product_id      UUID NOT NULL REFERENCES products(id),
    bom_id          UUID REFERENCES mrp_boms(id),
    quantity        NUMERIC(14,4) NOT NULL DEFAULT 1,
    uom_id          UUID REFERENCES uoms(id),
    lot_id          UUID,
    location_id     UUID,
    transfer_id     UUID,
    state           VARCHAR(20) NOT NULL DEFAULT 'draft'
                    CHECK (state IN ('draft','done')),
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by      UUID,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrp_unbuild_orders_mo_id ON mrp_unbuild_orders (mo_id);
CREATE INDEX IF NOT EXISTS idx_mrp_unbuild_orders_company_id ON mrp_unbuild_orders (company_id);
CREATE INDEX IF NOT EXISTS idx_mrp_unbuild_orders_branch_id ON mrp_unbuild_orders (branch_id);

-- ── Quality Control Points ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS mrp_quality_control_points (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name             VARCHAR(200) NOT NULL,
    product_id       UUID REFERENCES products(id),
    work_center_id   UUID REFERENCES mrp_work_centers(id),
    operation_id     UUID REFERENCES mrp_bom_operations(id),
    check_type       VARCHAR(20) NOT NULL DEFAULT 'pass_fail'
                     CHECK (check_type IN ('pass_fail','measure','photo','instruction')),
    measure_min      NUMERIC(14,4),
    measure_max      NUMERIC(14,4),
    measure_unit     VARCHAR(30),
    is_blocking      BOOLEAN NOT NULL DEFAULT true,
    instructions     TEXT,
    active           BOOLEAN NOT NULL DEFAULT true,
    company_id       UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id        UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by       UUID,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrp_qc_points_product_id ON mrp_quality_control_points (product_id);
CREATE INDEX IF NOT EXISTS idx_mrp_qc_points_work_center_id ON mrp_quality_control_points (work_center_id);
CREATE INDEX IF NOT EXISTS idx_mrp_qc_points_company_id ON mrp_quality_control_points (company_id);
CREATE INDEX IF NOT EXISTS idx_mrp_qc_points_branch_id ON mrp_quality_control_points (branch_id);

-- ── Quality Checks (per MO/WO instance) ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS mrp_quality_checks (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    control_point_id  UUID NOT NULL REFERENCES mrp_quality_control_points(id),
    mo_id             UUID REFERENCES mrp_manufacturing_orders(id),
    work_order_id     UUID REFERENCES mrp_work_orders(id),
    result            VARCHAR(20) NOT NULL DEFAULT 'pending'
                      CHECK (result IN ('pending','pass','fail','warning')),
    measure_value     NUMERIC(14,4),
    notes             TEXT,
    checked_by        UUID,
    checked_at        TIMESTAMPTZ,
    lot_id            UUID,
    company_id        UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id         UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrp_quality_checks_mo_id ON mrp_quality_checks (mo_id);
CREATE INDEX IF NOT EXISTS idx_mrp_quality_checks_work_order_id ON mrp_quality_checks (work_order_id);
CREATE INDEX IF NOT EXISTS idx_mrp_quality_checks_result ON mrp_quality_checks (result);
CREATE INDEX IF NOT EXISTS idx_mrp_quality_checks_company_id ON mrp_quality_checks (company_id);
CREATE INDEX IF NOT EXISTS idx_mrp_quality_checks_branch_id ON mrp_quality_checks (branch_id);

-- ── MRP Settings ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS mrp_settings (
    id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    auto_reserve_materials   BOOLEAN NOT NULL DEFAULT true,
    auto_create_work_orders  BOOLEAN NOT NULL DEFAULT true,
    default_location_src     UUID,
    default_location_dest    UUID,
    allow_overproduction     BOOLEAN NOT NULL DEFAULT false,
    mo_numbering_prefix      VARCHAR(20) NOT NULL DEFAULT 'MO',
    next_mo_number           INT NOT NULL DEFAULT 1,
    company_id               UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id                UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at               TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrp_settings_company_id ON mrp_settings (company_id);
CREATE INDEX IF NOT EXISTS idx_mrp_settings_branch_id ON mrp_settings (branch_id);

-- ── Purchase suggestions (mrp-purchase bridge) ─────────────────────────────
CREATE TABLE IF NOT EXISTS mrp_purchase_suggestions (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    mo_id               UUID NOT NULL REFERENCES mrp_manufacturing_orders(id) ON DELETE CASCADE,
    product_id          UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    product_name        VARCHAR(200) NOT NULL,
    quantity_needed     NUMERIC(20,4) NOT NULL DEFAULT 0,
    quantity_available  NUMERIC(20,4) NOT NULL DEFAULT 0,
    quantity_short      NUMERIC(20,4) NOT NULL DEFAULT 0,
    status              VARCHAR(20) NOT NULL DEFAULT 'pending',
    purchase_order_id   UUID,
    company_id          UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id           UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_mrp_purchase_suggestion_mo_product
    ON mrp_purchase_suggestions (mo_id, product_id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_mrp_purchase_suggestions_mo_id ON mrp_purchase_suggestions (mo_id);
CREATE INDEX IF NOT EXISTS idx_mrp_purchase_suggestions_status ON mrp_purchase_suggestions (status);
CREATE INDEX IF NOT EXISTS idx_mrp_purchase_suggestions_company_id ON mrp_purchase_suggestions (company_id);
CREATE INDEX IF NOT EXISTS idx_mrp_purchase_suggestions_branch_id ON mrp_purchase_suggestions (branch_id);

-- ── Product flag: can_be_manufactured ────────────────────────────────────────
ALTER TABLE products ADD COLUMN IF NOT EXISTS can_be_manufactured BOOLEAN NOT NULL DEFAULT false;

-- ── Production virtual location per warehouse ───────────────────────────────
-- Manufacturing needs a 'production' usage location as the source/destination of stock moves.
-- One is created per warehouse (like Transit and Inventory adjustment locations).
INSERT INTO inventory_locations (warehouse_id, code, name, usage, company_id, branch_id)
SELECT w.id, w.code || '/PROD', w.name || ' Production', 'production', w.company_id, w.branch_id
  FROM inventory_warehouses w
 WHERE NOT EXISTS (
   SELECT 1 FROM inventory_locations l WHERE l.warehouse_id = w.id AND l.usage = 'production'
 )
ON CONFLICT DO NOTHING;
