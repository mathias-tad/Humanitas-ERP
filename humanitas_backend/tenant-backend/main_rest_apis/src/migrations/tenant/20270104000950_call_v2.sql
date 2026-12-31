-- ==============================================================================
-- Unified Communications §31 v2: guest links, scheduled meetings, record context
-- Idempotent migration (20270104000950).
-- ==============================================================================

ALTER TABLE call_sessions ADD COLUMN IF NOT EXISTS source_model VARCHAR(64);
ALTER TABLE call_sessions ADD COLUMN IF NOT EXISTS source_id UUID;
ALTER TABLE call_sessions ADD COLUMN IF NOT EXISTS e2ee_enabled BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS call_guest_links (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id      UUID,
    branch_id       UUID,
    conversation_id UUID REFERENCES conversations(id) ON DELETE CASCADE,
    call_id         UUID,
    token           VARCHAR(96) NOT NULL,
    pin_hash        TEXT,
    expires_at      TIMESTAMPTZ NOT NULL,
    created_by      UUID NOT NULL,
    is_active       BOOLEAN NOT NULL DEFAULT true,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_call_guest_links_token ON call_guest_links (token);

CREATE TABLE IF NOT EXISTS call_meetings (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id       UUID,
    branch_id        UUID,
    title            VARCHAR(200) NOT NULL,
    conversation_id  UUID REFERENCES conversations(id) ON DELETE SET NULL,
    source_model     VARCHAR(64),
    source_id        UUID,
    scheduled_for    TIMESTAMPTZ NOT NULL,
    duration_minutes INTEGER NOT NULL DEFAULT 30,
    join_token       VARCHAR(96) NOT NULL,
    created_by       UUID NOT NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_call_meetings_token ON call_meetings (join_token);
CREATE INDEX IF NOT EXISTS idx_call_meetings_scheduled ON call_meetings (scheduled_for);
