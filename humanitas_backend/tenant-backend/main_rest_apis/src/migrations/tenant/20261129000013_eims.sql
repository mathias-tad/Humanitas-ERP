-- ==============================================================================
-- E-invoicing with the Ministry of Revenues (EIMS): onboarding, the counter chain, the outbox and
-- the audit log (featureslist §39; AGENTS.md rule 28; EIMS_REFERENCE.md §1, §5, §6).
--
--   * eims_settings: one row per company (NULL = the tenant's single company). The seller identity
--     (TIN, VAT number, address codes) is entered during onboarding and LOCKED afterwards; changing it
--     means re-opening onboarding, which is audited. MoR credentials and the private key are stored
--     encrypted by the API (AES-256-GCM, versioned keys) and never returned to a browser.
--   * eims_chain_state: InvoiceCounter / receipt counter and the last accepted IRN per company and
--     source system, allocated under a row lock so the chain never forks.
--   * eims_outbox: every document sent to MoR, append-only with an HMAC over its payload; what MoR did
--     not answer is retried with backoff and never lost. Rows are never deleted; only the delivery
--     columns change.
--   * eims_audit_log: every exchange with MoR (who, when, what was sent with secrets removed, what
--     came back). Append-only.
--   * invoices: the buyer address fields the printed invoice shows (sub-TIN, zone, kebele, house no).
--
-- Company/branch scope: 20261129000016_eims_scope.sql. Idempotent.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS eims_settings (
    id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    enabled                  BOOLEAN      NOT NULL DEFAULT false,
    environment              VARCHAR(10)  NOT NULL DEFAULT 'sandbox' CHECK (environment IN ('sandbox', 'production')),
    base_url                 VARCHAR(255) NOT NULL DEFAULT 'https://core.mor.gov.et',
    sandbox_url              VARCHAR(255),
    api_timeout_seconds      INTEGER      NOT NULL DEFAULT 15 CHECK (api_timeout_seconds BETWEEN 3 AND 120),
    -- Seller identity (EIMS_REFERENCE.md §3 Seller), locked after onboarding.
    seller_tin               VARCHAR(10)  CHECK (seller_tin IS NULL OR seller_tin ~ '^[0-9]{10}$'),
    seller_legal_name        VARCHAR(100),
    seller_trade_name        VARCHAR(100),
    seller_sub_tin           VARCHAR(15),
    seller_vat_number        VARCHAR(20),
    seller_vat_registered_on DATE,
    seller_region            VARCHAR(3),
    seller_city              VARCHAR(50),
    seller_zone              VARCHAR(100),
    seller_subcity           VARCHAR(100),
    seller_wereda            VARCHAR(50),
    seller_kebele            VARCHAR(100),
    seller_house_number      VARCHAR(50),
    seller_locality          VARCHAR(100),
    seller_phone             VARCHAR(20),
    seller_email             VARCHAR(100),
    business_size            VARCHAR(1)   CHECK (business_size IS NULL OR business_size IN ('S', 'M', 'L')),
    tax_account              VARCHAR(3)   NOT NULL DEFAULT 'VAT' CHECK (tax_account IN ('VAT', 'TOT')),
    -- A government seller issues G2C / G2B / G2G documents (zero-rated to businesses and consumers).
    seller_is_government     BOOLEAN      NOT NULL DEFAULT false,
    -- Source system (EIMS_REFERENCE.md §6): this ERP is one source system per company.
    system_type              VARCHAR(10)  NOT NULL DEFAULT 'ERP',
    system_number            VARCHAR(10),
    tax_center               VARCHAR(50),
    -- Encrypted by the API; NULL = not set. Never selected into responses.
    client_id_enc            TEXT,
    client_secret_enc        TEXT,
    api_key_enc              TEXT,
    private_key_enc          TEXT,
    key_passphrase_enc       TEXT,
    -- The INSA certificate is public; its expiry drives the 30-day alert.
    certificate_pem          TEXT,
    certificate_subject      VARCHAR(255),
    certificate_expires_at   TIMESTAMPTZ,
    onboarding_state         VARCHAR(10)  NOT NULL DEFAULT 'draft' CHECK (onboarding_state IN ('draft', 'locked')),
    locked_at                TIMESTAMPTZ,
    locked_by                UUID,
    last_test_at             TIMESTAMPTZ,
    last_test_ok             BOOLEAN,
    last_test_message        VARCHAR(500),
    company_id               UUID REFERENCES companies(id) ON DELETE CASCADE,
    branch_id                UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by               UUID,
    updated_by               UUID,
    created_at               TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at               TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT chk_eims_settings_locked CHECK (
        onboarding_state <> 'locked'
        OR (seller_tin IS NOT NULL AND seller_legal_name IS NOT NULL AND seller_region IS NOT NULL AND system_number IS NOT NULL)
    )
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_eims_settings_company
    ON eims_settings (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- The seller identity cannot change while onboarding is locked (EIMS_REFERENCE.md §5.6).
CREATE OR REPLACE FUNCTION trg_eims_settings_lock() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.onboarding_state = 'locked' AND NEW.onboarding_state = 'locked' AND (
           NEW.seller_tin IS DISTINCT FROM OLD.seller_tin OR NEW.seller_legal_name IS DISTINCT FROM OLD.seller_legal_name
        OR NEW.seller_trade_name IS DISTINCT FROM OLD.seller_trade_name OR NEW.seller_sub_tin IS DISTINCT FROM OLD.seller_sub_tin
        OR NEW.seller_vat_number IS DISTINCT FROM OLD.seller_vat_number OR NEW.seller_vat_registered_on IS DISTINCT FROM OLD.seller_vat_registered_on
        OR NEW.seller_region IS DISTINCT FROM OLD.seller_region OR NEW.seller_city IS DISTINCT FROM OLD.seller_city
        OR NEW.seller_zone IS DISTINCT FROM OLD.seller_zone OR NEW.seller_subcity IS DISTINCT FROM OLD.seller_subcity
        OR NEW.seller_wereda IS DISTINCT FROM OLD.seller_wereda OR NEW.seller_kebele IS DISTINCT FROM OLD.seller_kebele
        OR NEW.seller_house_number IS DISTINCT FROM OLD.seller_house_number OR NEW.tax_account IS DISTINCT FROM OLD.tax_account
        OR NEW.seller_is_government IS DISTINCT FROM OLD.seller_is_government
        OR NEW.system_number IS DISTINCT FROM OLD.system_number OR NEW.system_type IS DISTINCT FROM OLD.system_type
        OR NEW.company_id IS DISTINCT FROM OLD.company_id
    ) THEN
        RAISE EXCEPTION 'The seller identity is locked after e-invoicing onboarding; re-open onboarding to change it'
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_eims_settings_lock ON eims_settings;
CREATE TRIGGER trg_eims_settings_lock BEFORE UPDATE ON eims_settings FOR EACH ROW EXECUTE FUNCTION trg_eims_settings_lock();

CREATE TABLE IF NOT EXISTS eims_chain_state (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    system_number    VARCHAR(10)  NOT NULL,
    invoice_counter  BIGINT       NOT NULL DEFAULT 0 CHECK (invoice_counter >= 0),
    receipt_counter  BIGINT       NOT NULL DEFAULT 0 CHECK (receipt_counter >= 0),
    last_irn         VARCHAR(64),
    last_rrn         VARCHAR(64),
    company_id       UUID REFERENCES companies(id) ON DELETE CASCADE,
    branch_id        UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_eims_chain_state
    ON eims_chain_state (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid), system_number);

CREATE TABLE IF NOT EXISTS eims_outbox (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kind             VARCHAR(12)  NOT NULL CHECK (kind IN ('register', 'cancel', 'receipt', 'withholding')),
    endpoint         VARCHAR(40)  NOT NULL,
    invoice_id       UUID REFERENCES invoices(id),
    payment_id       UUID REFERENCES invoice_payments(id),
    counter          BIGINT,
    payload          JSONB        NOT NULL,
    payload_hmac     VARCHAR(64)  NOT NULL,
    status           VARCHAR(10)  NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed', 'dead')),
    attempts         INTEGER      NOT NULL DEFAULT 0,
    next_attempt_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    last_error_code  VARCHAR(20),
    last_error       VARCHAR(500),
    response         JSONB,
    sent_at          TIMESTAMPTZ,
    company_id       UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id        UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by       UUID,
    created_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_eims_outbox_due ON eims_outbox (next_attempt_at) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_eims_outbox_invoice ON eims_outbox (invoice_id, created_at);
CREATE INDEX IF NOT EXISTS idx_eims_outbox_payment ON eims_outbox (payment_id) WHERE payment_id IS NOT NULL;

-- Append-only: never deleted, and only the delivery columns may change (EIMS_REFERENCE.md §5.5).
CREATE OR REPLACE FUNCTION trg_eims_outbox_worm() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'The e-invoicing outbox is append-only' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.payload IS DISTINCT FROM OLD.payload OR NEW.payload_hmac IS DISTINCT FROM OLD.payload_hmac
       OR NEW.kind IS DISTINCT FROM OLD.kind OR NEW.endpoint IS DISTINCT FROM OLD.endpoint
       OR NEW.invoice_id IS DISTINCT FROM OLD.invoice_id OR NEW.payment_id IS DISTINCT FROM OLD.payment_id
       OR NEW.counter IS DISTINCT FROM OLD.counter OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
        RAISE EXCEPTION 'What was queued for MoR cannot be changed' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_eims_outbox_worm ON eims_outbox;
CREATE TRIGGER trg_eims_outbox_worm BEFORE UPDATE OR DELETE ON eims_outbox FOR EACH ROW EXECUTE FUNCTION trg_eims_outbox_worm();

CREATE TABLE IF NOT EXISTS eims_audit_log (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    action           VARCHAR(30)  NOT NULL,
    endpoint         VARCHAR(60),
    invoice_id       UUID,
    payment_id       UUID,
    outbox_id        UUID,
    http_status      INTEGER,
    mor_status       VARCHAR(40),
    mor_code         VARCHAR(20),
    success          BOOLEAN      NOT NULL,
    message          VARCHAR(1000),
    request          JSONB,
    response         JSONB,
    duration_ms      INTEGER,
    user_id          UUID,
    company_id       UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id        UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at       TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_eims_audit_created ON eims_audit_log (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_eims_audit_invoice ON eims_audit_log (invoice_id) WHERE invoice_id IS NOT NULL;

CREATE OR REPLACE FUNCTION trg_eims_audit_worm() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    -- Scope columns may still be filled by the scope triggers; nothing else changes.
    IF TG_OP = 'UPDATE' AND (to_jsonb(NEW) - ARRAY['company_id', 'branch_id']) = (to_jsonb(OLD) - ARRAY['company_id', 'branch_id']) THEN
        RETURN NEW;
    END IF;
    RAISE EXCEPTION 'The e-invoicing audit log is append-only' USING ERRCODE = 'check_violation';
END $$;
DROP TRIGGER IF EXISTS trg_eims_audit_worm ON eims_audit_log;
CREATE TRIGGER trg_eims_audit_worm BEFORE UPDATE OR DELETE ON eims_audit_log FOR EACH ROW EXECUTE FUNCTION trg_eims_audit_worm();

-- Buyer fields MoR and the printed invoice use, on the customer (rule 28: store on the source record)
-- and snapshotted on the invoice (EIMS_REFERENCE.md §3 Buyer).
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS sub_tin VARCHAR(15);
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS kebele VARCHAR(100);
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS house_number VARCHAR(50);
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS zone VARCHAR(100);
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS customer_sub_tin VARCHAR(15);
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS customer_zone VARCHAR(100);
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS customer_kebele VARCHAR(100);
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS customer_house_number VARCHAR(50);
-- Who posted it (MoR CashierName) and the time MoR saw (DocumentDetails.Date).
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS cashier_name VARCHAR(100);
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS eims_document_date TIMESTAMPTZ;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS eims_system_number VARCHAR(10);
ALTER TABLE invoice_payments ADD COLUMN IF NOT EXISTS eims_registered_at TIMESTAMPTZ;
