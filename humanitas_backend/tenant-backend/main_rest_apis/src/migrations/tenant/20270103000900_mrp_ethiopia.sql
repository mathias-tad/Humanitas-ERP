-- Stage 9 — Ethiopia-specific manufacturing: local compliance, units, labelling

-- Ethiopian production certificates for manufactured goods
CREATE TABLE IF NOT EXISTS mrp_production_certificates (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mo_id           UUID NOT NULL,
  certificate_no  VARCHAR(60) NOT NULL,
  product_id      UUID NOT NULL,
  batch_number    VARCHAR(60),
  production_date DATE NOT NULL,
  expiry_date     DATE,
  quantity        NUMERIC(20,4) NOT NULL,
  unit            VARCHAR(30) NOT NULL DEFAULT 'unit',
  inspector_id    UUID,
  status          VARCHAR(20) NOT NULL DEFAULT 'draft'
                    CHECK (status IN ('draft','issued','revoked')),
  notes           TEXT,
  company_id      UUID,
  branch_id       UUID,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrp_prod_cert_mo ON mrp_production_certificates (mo_id);
CREATE INDEX IF NOT EXISTS idx_mrp_prod_cert_product ON mrp_production_certificates (product_id);
CREATE INDEX IF NOT EXISTS idx_mrp_prod_cert_company ON mrp_production_certificates (company_id) WHERE company_id IS NOT NULL;

-- Ethiopian product labelling requirements (Amharic + English bilingual labels)
CREATE TABLE IF NOT EXISTS mrp_label_templates (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name            VARCHAR(120) NOT NULL,
  product_id      UUID,
  label_type      VARCHAR(30) NOT NULL DEFAULT 'product'
                    CHECK (label_type IN ('product','batch','shipping','warning')),
  content_en      TEXT,
  content_am      TEXT,
  includes_expiry BOOLEAN NOT NULL DEFAULT false,
  includes_batch  BOOLEAN NOT NULL DEFAULT false,
  includes_origin BOOLEAN NOT NULL DEFAULT true,
  active          BOOLEAN NOT NULL DEFAULT true,
  company_id      UUID,
  branch_id       UUID,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrp_label_tmpl_product ON mrp_label_templates (product_id) WHERE product_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_mrp_label_tmpl_company ON mrp_label_templates (company_id) WHERE company_id IS NOT NULL;

-- Ethiopian unit of measurement mapping (local ↔ international)
CREATE TABLE IF NOT EXISTS mrp_local_units (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  local_name      VARCHAR(60) NOT NULL,
  local_name_am   VARCHAR(60),
  international_code VARCHAR(10) NOT NULL,
  conversion_factor NUMERIC(20,6) NOT NULL DEFAULT 1,
  category        VARCHAR(30) NOT NULL DEFAULT 'weight'
                    CHECK (category IN ('weight','volume','length','area','count','time')),
  active          BOOLEAN NOT NULL DEFAULT true,
  company_id      UUID,
  branch_id       UUID,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mrp_local_units_company ON mrp_local_units (company_id) WHERE company_id IS NOT NULL;
