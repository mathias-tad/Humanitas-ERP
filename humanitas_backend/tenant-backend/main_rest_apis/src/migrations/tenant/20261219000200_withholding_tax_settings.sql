-- Withholding tax rate settings (AGENTS.md rule 28, v9 item 5).
--
-- Income Tax (Amendment) Proclamation No. 1395/2025, in force for domestic withholding from
-- 7 August 2025, raised withholding on domestic payments to 3%. It applies to goods of
-- ETB 20,000 or more and services of ETB 10,000 or more per contract (replaces the old
-- 2% / 10,000 / 3,000 schedule from Proclamation 979/2016).
--
-- One default rate is seeded; admins can add others. The rate is chosen on the vendor bill,
-- not on each payment. The certificate uses the bill's amount_withholding.

CREATE TABLE IF NOT EXISTS withholding_tax_rates (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code                VARCHAR(10)   NOT NULL,
    name                VARCHAR(100)  NOT NULL,
    description         VARCHAR(500),
    rate                NUMERIC(5,2)  NOT NULL DEFAULT 3,
    goods_threshold     NUMERIC(20,2) NOT NULL DEFAULT 0,
    services_threshold  NUMERIC(20,2) NOT NULL DEFAULT 0,
    is_default          BOOLEAN       NOT NULL DEFAULT false,
    is_active           BOOLEAN       NOT NULL DEFAULT true,
    mor_type            VARCHAR(10)   NOT NULL DEFAULT 'TWHT'
                        CHECK (mor_type IN ('TWHT', 'WTHOT', 'WHOP2')),
    company_id          UUID,
    branch_id           UUID,
    created_by          UUID,
    updated_by          UUID,
    created_at          TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ   NOT NULL DEFAULT now()
);

-- Functional unique index: one code per company (NULL = shared by all companies).
CREATE UNIQUE INDEX IF NOT EXISTS uq_wht_rates_code_company
    ON withholding_tax_rates (code, COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid));

CREATE INDEX IF NOT EXISTS idx_wht_rates_company ON withholding_tax_rates (company_id);

-- Seed the default rate from Proclamation 1395/2025 (idempotent).
INSERT INTO withholding_tax_rates (code, name, description, rate, goods_threshold, services_threshold, is_default, mor_type)
SELECT 'TWHT3', 'Income tax withholding (3%)',
       'Domestic payments to VAT-registered vendors: 3% on goods >= ETB 20,000 and services >= ETB 10,000 per contract (Proclamation 1395/2025)',
       3, 20000, 10000, true, 'TWHT'
WHERE NOT EXISTS (SELECT 1 FROM withholding_tax_rates WHERE code = 'TWHT3' AND company_id IS NULL);

-- Add withholding_rate_id on withholding_certificates to link to the rate used.
DO $$ BEGIN ALTER TABLE withholding_certificates ADD COLUMN withholding_rate_id UUID REFERENCES withholding_tax_rates(id); EXCEPTION WHEN duplicate_column THEN NULL; END $$;

-- Withholding is chosen on the bill, not per payment. The bill holds the total withholding amount.
DO $$ BEGIN ALTER TABLE vendor_bills ADD COLUMN withholding_rate_id UUID; EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE vendor_bills ADD COLUMN amount_withholding NUMERIC(20,2) NOT NULL DEFAULT 0; EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE vendor_bills ADD COLUMN withholding_note VARCHAR(500); EXCEPTION WHEN duplicate_column THEN NULL; END $$;

-- One certificate per bill (link on vendor_bills).
DO $$ BEGIN ALTER TABLE vendor_bills ADD COLUMN withholding_certificate_id UUID; EXCEPTION WHEN duplicate_column THEN NULL; END $$;
