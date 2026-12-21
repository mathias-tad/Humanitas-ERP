-- ==============================================================================
-- Payment follow-up of overdue customers (featureslist §6, Accounts Receivable):
--   account_followup_levels   the company's levels: from how many days overdue (oldest invoice),
--                             the suggested action (email, letter, call, note) and the reminder text.
--   account_followup_actions  every follow-up done: the level, the action, an email's result
--                             (sent / failed and why), the note, the overdue amount and invoices then.
-- Reminders are only sent when a person asks. Idempotent.
-- ==============================================================================
CREATE TABLE IF NOT EXISTS account_followup_levels (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name          VARCHAR(80) NOT NULL,
    days_overdue  INTEGER NOT NULL CHECK (days_overdue BETWEEN 0 AND 3650),
    action        VARCHAR(10) NOT NULL DEFAULT 'email' CHECK (action IN ('email', 'letter', 'call', 'note')),
    message       TEXT,
    company_id    UUID REFERENCES companies(id) ON DELETE CASCADE,
    branch_id     UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by    UUID,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_account_followup_levels_days
    ON account_followup_levels (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid), days_overdue);

CREATE TABLE IF NOT EXISTS account_followup_actions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    partner_id      UUID REFERENCES contacts(id) ON DELETE CASCADE,
    partner_name    VARCHAR(255),
    level_id        UUID REFERENCES account_followup_levels(id) ON DELETE SET NULL,
    level_name      VARCHAR(80),
    level_days      INTEGER,
    action          VARCHAR(10) NOT NULL CHECK (action IN ('email', 'letter', 'call', 'note')),
    status          VARCHAR(10) NOT NULL DEFAULT 'done' CHECK (status IN ('done', 'sent', 'failed')),
    sent_to         VARCHAR(255),
    subject         VARCHAR(255),
    note            TEXT,
    overdue_amount  NUMERIC(20,2) NOT NULL DEFAULT 0,
    oldest_days     INTEGER NOT NULL DEFAULT 0,
    documents       JSONB NOT NULL DEFAULT '[]'::jsonb,
    error           TEXT,
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by      UUID,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_account_followup_actions_partner ON account_followup_actions (partner_id, created_at DESC);
