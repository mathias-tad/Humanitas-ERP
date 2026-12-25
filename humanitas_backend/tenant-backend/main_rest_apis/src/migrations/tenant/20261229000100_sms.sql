-- ==============================================================================
-- SMS for the whole system (Settings -> SMS): one gateway per tenant (AfroMessage, GeezSMS, Twilio
-- or another HTTP gateway) used by every module that texts people: customer messages from
-- Invoicing, and later reminders and alerts. The API token is encrypted by the API (AES-256-GCM)
-- and never returned. Every message sent, refused or skipped is logged in sms_messages.
-- company_id NULL = the whole tenant (scope in 20261229000101). Idempotent.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS sms_settings (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    enabled        BOOLEAN      NOT NULL DEFAULT false,
    provider       VARCHAR(20)  NOT NULL DEFAULT 'afromessage' CHECK (provider IN ('afromessage', 'geezsms', 'twilio', 'http')),
    token_enc      TEXT,
    -- Sender name (AfroMessage), short code id (GeezSMS), From number or messaging service (Twilio).
    sender         VARCHAR(80),
    -- AfroMessage identifier id.
    identifier     VARCHAR(80),
    account_sid    VARCHAR(80),
    api_url        TEXT,
    http_method    VARCHAR(4)   CHECK (http_method IS NULL OR http_method IN ('GET', 'POST')),
    auth_header    VARCHAR(60),
    body_template  TEXT,
    callback_url   TEXT,
    -- No more than this many messages a day (protects the balance from a loop or a mistake).
    daily_limit    INTEGER      NOT NULL DEFAULT 500 CHECK (daily_limit BETWEEN 1 AND 100000),
    company_id     UUID,
    branch_id      UUID,
    updated_by     UUID,
    created_at     TIMESTAMP    NOT NULL DEFAULT now(),
    updated_at     TIMESTAMP    NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_sms_settings_tenant ON sms_settings ((company_id IS NULL)) WHERE company_id IS NULL;

CREATE TABLE IF NOT EXISTS sms_messages (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    to_phone            VARCHAR(20)  NOT NULL,
    body                TEXT         NOT NULL,
    segments            INTEGER      NOT NULL DEFAULT 1,
    encoding            VARCHAR(6),
    -- What it was for: test, customer_message, ...
    purpose             VARCHAR(40)  NOT NULL,
    reference_type      VARCHAR(30),
    reference_id        UUID,
    status              VARCHAR(8)   NOT NULL CHECK (status IN ('sent', 'failed', 'skipped')),
    provider            VARCHAR(20),
    provider_message_id VARCHAR(120),
    http_status         INTEGER,
    error               TEXT,
    duration_ms         INTEGER,
    user_id             UUID,
    company_id          UUID,
    branch_id           UUID,
    created_at          TIMESTAMP    NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sms_messages_created ON sms_messages (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sms_messages_reference ON sms_messages (reference_type, reference_id);
