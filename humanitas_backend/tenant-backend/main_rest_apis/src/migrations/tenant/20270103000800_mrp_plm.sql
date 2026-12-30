-- Stage 8 — PLM: Engineering Change Orders, BoM versioning, Process Recipes

-- Engineering Change Orders (ECOs) drive controlled changes to BoMs, routings and products
CREATE TABLE IF NOT EXISTS mrp_eco (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name          VARCHAR(60) NOT NULL,
  title         VARCHAR(200) NOT NULL,
  state         VARCHAR(20) NOT NULL DEFAULT 'draft'
                  CHECK (state IN ('draft','in_review','approved','in_progress','done','cancelled')),
  priority      VARCHAR(10) NOT NULL DEFAULT 'normal'
                  CHECK (priority IN ('low','normal','high','urgent')),
  eco_type      VARCHAR(20) NOT NULL DEFAULT 'bom_change'
                  CHECK (eco_type IN ('bom_change','routing_change','product_change','process_change','other')),
  product_id    UUID,
  bom_id        UUID,
  requested_by  UUID,
  approved_by   UUID,
  approved_at   TIMESTAMPTZ,
  effective_date DATE,
  description   TEXT,
  reason        TEXT,
  impact_analysis TEXT,
  notes         TEXT,
  company_id    UUID,
  branch_id     UUID,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrp_eco_state ON mrp_eco (state);
CREATE INDEX IF NOT EXISTS idx_mrp_eco_product ON mrp_eco (product_id) WHERE product_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_mrp_eco_company ON mrp_eco (company_id) WHERE company_id IS NOT NULL;

-- ECO revision lines: each line describes one change (add/remove/modify a BoM line, change a field, etc.)
CREATE TABLE IF NOT EXISTS mrp_eco_lines (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  eco_id        UUID NOT NULL REFERENCES mrp_eco(id) ON DELETE CASCADE,
  change_type   VARCHAR(20) NOT NULL
                  CHECK (change_type IN ('add_line','remove_line','modify_line','change_field','add_step','remove_step','modify_step')),
  target_table  VARCHAR(60),
  target_id     UUID,
  field_name    VARCHAR(100),
  old_value     TEXT,
  new_value     TEXT,
  description   TEXT,
  seq           INT NOT NULL DEFAULT 0,
  company_id    UUID,
  branch_id     UUID,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrp_eco_lines_eco ON mrp_eco_lines (eco_id);

-- BoM Versions: immutable snapshots of a BoM at a point in time
CREATE TABLE IF NOT EXISTS mrp_bom_versions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bom_id        UUID NOT NULL,
  version       INT NOT NULL DEFAULT 1,
  eco_id        UUID REFERENCES mrp_eco(id) ON DELETE SET NULL,
  state         VARCHAR(20) NOT NULL DEFAULT 'draft'
                  CHECK (state IN ('draft','active','obsolete')),
  effective_from DATE,
  effective_to   DATE,
  snapshot       JSONB NOT NULL DEFAULT '{}',
  notes          TEXT,
  created_by     UUID,
  company_id     UUID,
  branch_id      UUID,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (bom_id, version)
);
CREATE INDEX IF NOT EXISTS idx_mrp_bom_versions_bom ON mrp_bom_versions (bom_id);
CREATE INDEX IF NOT EXISTS idx_mrp_bom_versions_state ON mrp_bom_versions (state);
CREATE INDEX IF NOT EXISTS idx_mrp_bom_versions_company ON mrp_bom_versions (company_id) WHERE company_id IS NOT NULL;

-- Process Recipes: define process parameters for a BoM + work-center combination
CREATE TABLE IF NOT EXISTS mrp_process_recipes (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name            VARCHAR(120) NOT NULL,
  bom_id          UUID NOT NULL,
  work_center_id  UUID,
  product_id      UUID,
  version         INT NOT NULL DEFAULT 1,
  state           VARCHAR(20) NOT NULL DEFAULT 'draft'
                    CHECK (state IN ('draft','active','obsolete')),
  description     TEXT,
  notes           TEXT,
  company_id      UUID,
  branch_id       UUID,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrp_process_recipes_bom ON mrp_process_recipes (bom_id);
CREATE INDEX IF NOT EXISTS idx_mrp_process_recipes_company ON mrp_process_recipes (company_id) WHERE company_id IS NOT NULL;

-- Process Recipe parameters: key-value pairs for each recipe step
CREATE TABLE IF NOT EXISTS mrp_recipe_parameters (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipe_id       UUID NOT NULL REFERENCES mrp_process_recipes(id) ON DELETE CASCADE,
  param_name      VARCHAR(100) NOT NULL,
  param_type      VARCHAR(20) NOT NULL DEFAULT 'number'
                    CHECK (param_type IN ('number','text','boolean','range','select')),
  target_value    TEXT,
  min_value       NUMERIC(20,4),
  max_value       NUMERIC(20,4),
  unit            VARCHAR(30),
  seq             INT NOT NULL DEFAULT 0,
  required        BOOLEAN NOT NULL DEFAULT false,
  company_id      UUID,
  branch_id       UUID,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrp_recipe_params_recipe ON mrp_recipe_parameters (recipe_id);
