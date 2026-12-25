-- ==============================================================================
-- INSA certificates for e-invoicing (MoR certificate guideline §3; INSA ICA submission rules,
-- December 2026). Every key and certificate the company has had, so a renewal never loses the one
-- still in use:
--   - pending: the key and request were generated here; waiting for INSA's certificate;
--   - active: signs the sign-in to MoR (copied into eims_settings);
--   - backup: the one before; kept with its key, and can be used again while it is valid;
--   - retired: replaced or expired; kept for the record.
-- The private key is encrypted by the API (AES-256-GCM, EimsSecrets) and never returned. The
-- request (CSR) and certificates are public. Requests to INSA are logged in eims_insa_requests.
-- Per company like eims_settings (scope in 20261228000101). Idempotent.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS eims_certificates (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    status               VARCHAR(10)  NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'backup', 'retired')),
    -- How it came: a request generated here, or a key and certificate entered by hand.
    origin               VARCHAR(10)  NOT NULL DEFAULT 'generated' CHECK (origin IN ('generated', 'entered')),
    private_key_enc      TEXT,
    key_passphrase_enc   TEXT,
    key_bits             INTEGER,
    csr_pem              TEXT,
    -- What the request asks for (CN = TIN, serialNumber = system number, O, OU, email).
    subject_tin          VARCHAR(10),
    subject_system       VARCHAR(20),
    subject_org          VARCHAR(100),
    subject_unit         VARCHAR(100),
    contact_email        VARCHAR(150),
    request_type         VARCHAR(12)  NOT NULL DEFAULT 'new' CHECK (request_type IN ('new', 'renewal', 'revocation')),
    -- The certificate INSA issued, and the CA certificates that came with it.
    certificate_pem      TEXT,
    chain_pem            TEXT,
    certificate_subject  VARCHAR(500),
    certificate_issuer   VARCHAR(500),
    certificate_serial   VARCHAR(80),
    fingerprint_sha256   VARCHAR(100),
    valid_from           TIMESTAMPTZ,
    expires_at           TIMESTAMPTZ,
    installed_at         TIMESTAMPTZ,
    installed_by         UUID,
    activated_at         TIMESTAMPTZ,
    activated_by         UUID,
    retired_at           TIMESTAMPTZ,
    -- Expiry warnings already sent (30, 14, 7, 1 days; daily once expired).
    alerted_threshold    INTEGER,
    alerted_expired_on   DATE,
    note                 VARCHAR(500),
    company_id           UUID REFERENCES companies(id) ON DELETE CASCADE,
    branch_id            UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by           UUID,
    created_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at           TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_eims_certificates_status ON eims_certificates (status, expires_at);
-- One certificate in use per company.
CREATE UNIQUE INDEX IF NOT EXISTS uq_eims_certificates_active
    ON eims_certificates (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid)) WHERE status = 'active';

CREATE TABLE IF NOT EXISTS eims_insa_requests (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    certificate_id   UUID         NOT NULL REFERENCES eims_certificates(id) ON DELETE CASCADE,
    request_type     VARCHAR(12)  NOT NULL CHECK (request_type IN ('new', 'renewal', 'revocation')),
    -- sent: the app emailed INSA; failed: the mail server refused; prepared: the files were made for
    -- the person to send (the mail server does not send from the request's email).
    status           VARCHAR(10)  NOT NULL CHECK (status IN ('sent', 'failed', 'prepared')),
    sent_to          VARCHAR(150),
    sent_from        VARCHAR(150),
    subject          VARCHAR(255),
    error            VARCHAR(500),
    user_id          UUID,
    company_id       UUID REFERENCES companies(id) ON DELETE CASCADE,
    branch_id        UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at       TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_eims_insa_requests_cert ON eims_insa_requests (certificate_id, created_at DESC);

-- The certificate request form details (INSA's E-Invoice Digital Certificate Request Form).
ALTER TABLE eims_settings ADD COLUMN IF NOT EXISTS insa_email          VARCHAR(150) NOT NULL DEFAULT 'ica@insa.gov.et';
ALTER TABLE eims_settings ADD COLUMN IF NOT EXISTS csr_contact_name    VARCHAR(150);
ALTER TABLE eims_settings ADD COLUMN IF NOT EXISTS csr_contact_email   VARCHAR(150);
ALTER TABLE eims_settings ADD COLUMN IF NOT EXISTS csr_contact_phone   VARCHAR(30);
ALTER TABLE eims_settings ADD COLUMN IF NOT EXISTS csr_contact_address VARCHAR(200);
ALTER TABLE eims_settings ADD COLUMN IF NOT EXISTS csr_department      VARCHAR(100);
ALTER TABLE eims_settings ADD COLUMN IF NOT EXISTS software_supplier   VARCHAR(150);
ALTER TABLE eims_settings ADD COLUMN IF NOT EXISTS certificate_id      UUID REFERENCES eims_certificates(id) ON DELETE SET NULL;

-- A key and certificate entered before this migration become the active certificate.
INSERT INTO eims_certificates (status, origin, private_key_enc, key_passphrase_enc, certificate_pem, certificate_subject, expires_at,
                               subject_tin, subject_system, subject_org, installed_at, activated_at, company_id, note)
SELECT 'active', 'entered', s.private_key_enc, s.key_passphrase_enc, s.certificate_pem, s.certificate_subject, s.certificate_expires_at,
       s.seller_tin, s.system_number, s.seller_legal_name, s.updated_at, s.updated_at, s.company_id, 'Entered before certificate management'
  FROM eims_settings s
 WHERE s.certificate_pem IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM eims_certificates c WHERE c.company_id IS NOT DISTINCT FROM s.company_id);
UPDATE eims_settings s SET certificate_id = c.id
  FROM eims_certificates c
 WHERE s.certificate_id IS NULL AND c.status = 'active' AND c.company_id IS NOT DISTINCT FROM s.company_id;
