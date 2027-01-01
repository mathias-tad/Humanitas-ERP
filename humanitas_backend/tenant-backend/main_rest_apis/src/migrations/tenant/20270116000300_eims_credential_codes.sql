-- ==============================================================================
-- One-time codes for changing MoR credentials (featureslist §39): a user asks for a code by email or
-- SMS and must enter it before the client id, secret, API key, private key, passphrase, certificate,
-- MoR address or environment can be changed once set. Only a salted hash of the code is kept.
-- Idempotent; no data is removed.
-- ==============================================================================
CREATE TABLE IF NOT EXISTS eims_credential_codes (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    channel     VARCHAR(10) NOT NULL CHECK (channel IN ('email', 'sms')),
    sent_to     VARCHAR(120),
    code_salt   VARCHAR(64) NOT NULL,
    code_hash   VARCHAR(128) NOT NULL,
    expires_at  TIMESTAMPTZ NOT NULL,
    attempts    INT NOT NULL DEFAULT 0,
    used_at     TIMESTAMPTZ,
    company_id  UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id   UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_eims_credential_codes_user ON eims_credential_codes (user_id, created_at DESC);
