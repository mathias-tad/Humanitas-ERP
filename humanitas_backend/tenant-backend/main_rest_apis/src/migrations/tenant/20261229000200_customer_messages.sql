-- ==============================================================================
-- Customer messages (Settings -> Customer messages) and public document links.
--
-- document_links: a link the customer opens without signing in to see and print their invoice,
--   credit or debit note, or receipt (MoR layout). Only the SHA-256 of the token is stored; the
--   token is 32 random bytes. A link can be revoked and expires; views are counted.
-- customer_message_settings: per event, whether the customer is emailed and/or texted, and the
--   SMS wording ({customer}, {document}, {number}, {amount}, {due}, {link}, {company}, ...). The
--   master switch `auto_send` sends them on their own; off, they are sent from the document only.
-- customer_messages: every message sent to a customer (email or SMS), with the link it carried.
-- Per company (NULL = all); scope in 20261229000201. Idempotent.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS document_links (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    token_hash      CHAR(64)     NOT NULL UNIQUE,
    kind            VARCHAR(10)  NOT NULL CHECK (kind IN ('invoice', 'payment')),
    record_id       UUID         NOT NULL,
    expires_at      TIMESTAMP,
    revoked_at      TIMESTAMP,
    revoked_by      UUID,
    views           INTEGER      NOT NULL DEFAULT 0,
    last_viewed_at  TIMESTAMP,
    company_id      UUID,
    branch_id       UUID,
    created_by      UUID,
    created_at      TIMESTAMP    NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_document_links_record ON document_links (kind, record_id);

CREATE TABLE IF NOT EXISTS customer_message_settings (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    auto_send       BOOLEAN      NOT NULL DEFAULT false,
    -- Only documents posted after automatic sending was switched on are sent on their own.
    auto_send_since TIMESTAMP,
    -- How long a public link works (days); NULL = until revoked.
    link_days       INTEGER      DEFAULT 365 CHECK (link_days IS NULL OR link_days BETWEEN 1 AND 3650),
    -- { "<event>": { "email": true, "sms": true, "sms_text": "..." } }
    events          JSONB        NOT NULL DEFAULT '{}'::jsonb,
    company_id      UUID,
    branch_id       UUID,
    updated_by      UUID,
    updated_at      TIMESTAMP    NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_customer_message_settings_company ON customer_message_settings (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid));

CREATE TABLE IF NOT EXISTS customer_messages (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event           VARCHAR(30)  NOT NULL,
    channel         VARCHAR(5)   NOT NULL CHECK (channel IN ('email', 'sms')),
    -- auto: sent on its own; manual: Send to customer.
    trigger         VARCHAR(6)   NOT NULL DEFAULT 'auto' CHECK (trigger IN ('auto', 'manual')),
    recipient       VARCHAR(150) NOT NULL,
    customer_id     UUID,
    customer_name   VARCHAR(255),
    invoice_id      UUID,
    payment_id      UUID,
    document_name   VARCHAR(60),
    link_id         UUID,
    subject         VARCHAR(255),
    body            TEXT,
    status          VARCHAR(8)   NOT NULL CHECK (status IN ('sent', 'failed', 'skipped')),
    error           TEXT,
    user_id         UUID,
    company_id      UUID,
    branch_id       UUID,
    created_at      TIMESTAMP    NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_customer_messages_created ON customer_messages (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_customer_messages_invoice ON customer_messages (invoice_id);
-- One automatic message per event, document and channel (a retried job never texts twice).
CREATE UNIQUE INDEX IF NOT EXISTS uq_customer_messages_auto
    ON customer_messages (event, channel, COALESCE(payment_id, invoice_id))
    WHERE trigger = 'auto' AND status = 'sent';

-- POS: the number the cashier typed for this sale (optional), so the customer is texted the invoice
-- and receipt once MoR registers them. Kept on the sale only; no contact is created.
ALTER TABLE pos_order ADD COLUMN IF NOT EXISTS customer_phone VARCHAR(20);
