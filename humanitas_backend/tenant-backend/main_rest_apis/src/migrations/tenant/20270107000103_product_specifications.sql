-- Products §1 Media & Specifications: specification attributes per category.
-- A category defines which specifications its products should have (e.g. "Weight", "Battery life").
-- Products then fill in the values. This is separate from variant attributes.

CREATE TABLE IF NOT EXISTS product_spec_definitions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category_id     UUID         NOT NULL REFERENCES product_categories(id) ON DELETE CASCADE,
    name            VARCHAR(100) NOT NULL,
    spec_type       VARCHAR(20)  NOT NULL DEFAULT 'text' CHECK (spec_type IN ('text', 'number', 'boolean', 'select')),
    unit            VARCHAR(30),
    options         JSONB,
    is_required     BOOLEAN      NOT NULL DEFAULT false,
    sort_order      INTEGER      NOT NULL DEFAULT 0,
    is_active       BOOLEAN      NOT NULL DEFAULT true,
    company_id      UUID,
    branch_id       UUID,
    created_by      UUID,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_product_spec_defs_cat_name ON product_spec_definitions (category_id, lower(name));
CREATE INDEX IF NOT EXISTS idx_product_spec_defs_category ON product_spec_definitions (category_id);

CREATE TABLE IF NOT EXISTS product_spec_values (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id      UUID         NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    spec_id         UUID         NOT NULL REFERENCES product_spec_definitions(id) ON DELETE CASCADE,
    value_text      TEXT,
    value_number    NUMERIC(20,4),
    value_boolean   BOOLEAN,
    company_id      UUID,
    branch_id       UUID,
    created_by      UUID,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT uq_product_spec_values_product_spec UNIQUE (product_id, spec_id)
);
CREATE INDEX IF NOT EXISTS idx_product_spec_values_product ON product_spec_values (product_id);
