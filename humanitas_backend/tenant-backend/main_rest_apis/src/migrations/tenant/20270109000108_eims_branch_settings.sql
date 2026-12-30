-- E-invoicing per branch (featureslist §39): a branch can carry its own seller address, sub-TIN, trade
-- name, contact, tax center and POS auto-send choice; the TIN, legal name, VAT number, credentials and
-- certificate stay the company's (E-invoicing settings, locked at onboarding). An empty field means the
-- company's value. Branch documents send the branch's details to MoR as SellerDetails.
CREATE TABLE IF NOT EXISTS eims_branch_settings (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id          UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id           UUID NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
    seller_sub_tin      VARCHAR(15),
    seller_trade_name   VARCHAR(100),
    seller_region       VARCHAR(3),
    seller_city         VARCHAR(50),
    seller_zone         VARCHAR(100),
    seller_subcity      VARCHAR(100),
    seller_wereda       VARCHAR(50),
    seller_kebele       VARCHAR(100),
    seller_house_number VARCHAR(50),
    seller_locality     VARCHAR(100),
    seller_phone        VARCHAR(20),
    seller_email        VARCHAR(100),
    tax_center          VARCHAR(100),
    auto_send_pos       BOOLEAN,
    created_by          UUID,
    updated_by          UUID,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_eims_branch_settings_branch ON eims_branch_settings (branch_id);
CREATE INDEX IF NOT EXISTS idx_eims_branch_settings_company_id ON eims_branch_settings (company_id);
