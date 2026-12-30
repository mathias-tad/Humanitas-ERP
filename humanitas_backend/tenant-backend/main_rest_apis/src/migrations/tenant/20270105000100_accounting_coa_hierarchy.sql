-- ==============================================================================
-- Chart of Accounts hierarchy, recurring entries, fiscal periods and attachments.
-- (featureslist §6: COA hierarchy, numbering, sub-account grouping, recurring
-- entries, fiscal year definition, period locks, entry attachments, audit report)
-- Idempotent. No data removed.
-- ==============================================================================

-- ── COA hierarchy: parent_id for sub-account grouping ────────────────────────
ALTER TABLE account_accounts ADD COLUMN IF NOT EXISTS parent_id UUID REFERENCES account_accounts(id) ON DELETE SET NULL;
ALTER TABLE account_accounts ADD COLUMN IF NOT EXISTS level SMALLINT NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_account_accounts_parent ON account_accounts (parent_id) WHERE parent_id IS NOT NULL;

-- ── Fiscal periods: one per month, lockable independently ────────────────────
CREATE TABLE IF NOT EXISTS account_fiscal_periods (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name        VARCHAR(40) NOT NULL,
    date_from   DATE NOT NULL,
    date_to     DATE NOT NULL,
    state       VARCHAR(10) NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'closed')),
    closed_at   TIMESTAMPTZ,
    closed_by   UUID,
    company_id  UUID REFERENCES companies(id) ON DELETE CASCADE,
    branch_id   UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_fiscal_period_range CHECK (date_from <= date_to)
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_fiscal_periods_range
    ON account_fiscal_periods (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid), date_from, date_to);

-- Guard: refuse posting into a closed period.
CREATE OR REPLACE FUNCTION accounting_fiscal_period_guard() RETURNS TRIGGER AS $$
DECLARE
    v_closed RECORD;
BEGIN
    IF NEW.state = 'posted' THEN
        SELECT fp.name, fp.date_from, fp.date_to INTO v_closed
          FROM account_fiscal_periods fp
         WHERE fp.state = 'closed'
           AND fp.company_id IS NOT DISTINCT FROM NEW.company_id
           AND NEW.entry_date BETWEEN fp.date_from AND fp.date_to
         LIMIT 1;
        IF v_closed IS NOT NULL THEN
            RAISE EXCEPTION 'The period "%" (% to %) is closed', v_closed.name, v_closed.date_from, v_closed.date_to
                USING ERRCODE = 'check_violation';
        END IF;
    END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_journal_entries_fiscal_period ON journal_entries;
CREATE TRIGGER trg_journal_entries_fiscal_period BEFORE UPDATE ON journal_entries
    FOR EACH ROW EXECUTE FUNCTION accounting_fiscal_period_guard();

-- ── Recurring journal entries ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS account_recurring_entries (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            VARCHAR(200) NOT NULL,
    journal_id      UUID NOT NULL REFERENCES account_journals(id) ON DELETE RESTRICT,
    ref             VARCHAR(300),
    partner_id      UUID REFERENCES contacts(id) ON DELETE SET NULL,
    -- Interval: daily, weekly, monthly, quarterly, yearly.
    frequency       VARCHAR(12) NOT NULL DEFAULT 'monthly' CHECK (frequency IN ('daily', 'weekly', 'monthly', 'quarterly', 'yearly')),
    next_date       DATE NOT NULL,
    end_date        DATE,
    -- How many occurrences left; NULL = unlimited.
    remaining       INTEGER CHECK (remaining IS NULL OR remaining >= 0),
    is_active       BOOLEAN NOT NULL DEFAULT true,
    -- Scheduler lock: set to now() when the cron picks it up, cleared on completion.
    locked_at       TIMESTAMPTZ,
    last_posted_at  TIMESTAMPTZ,
    last_entry_id   UUID REFERENCES journal_entries(id) ON DELETE SET NULL,
    company_id      UUID REFERENCES companies(id) ON DELETE CASCADE,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by      UUID,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS account_recurring_lines (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    recurring_id     UUID NOT NULL REFERENCES account_recurring_entries(id) ON DELETE CASCADE,
    account_id       UUID NOT NULL REFERENCES account_accounts(id) ON DELETE RESTRICT,
    partner_id       UUID REFERENCES contacts(id) ON DELETE SET NULL,
    label            VARCHAR(300),
    debit            NUMERIC(20,2) NOT NULL DEFAULT 0 CHECK (debit >= 0),
    credit           NUMERIC(20,2) NOT NULL DEFAULT 0 CHECK (credit >= 0),
    sequence         INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT chk_recurring_line_one_side CHECK ((debit > 0 AND credit = 0) OR (credit > 0 AND debit = 0))
);
CREATE INDEX IF NOT EXISTS idx_recurring_lines_parent ON account_recurring_lines (recurring_id);

-- ── Entry attachments (using existing upload pattern) ────────────────────────
CREATE TABLE IF NOT EXISTS account_entry_attachments (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entry_id    UUID NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
    file_name   VARCHAR(300) NOT NULL,
    file_path   VARCHAR(600) NOT NULL,
    file_size   INTEGER NOT NULL DEFAULT 0,
    mime_type   VARCHAR(100),
    uploaded_by UUID,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_entry_attachments_entry ON account_entry_attachments (entry_id);

-- Guard: no attachments added or removed on posted entries (must reverse first).
CREATE OR REPLACE FUNCTION accounting_attachment_guard() RETURNS TRIGGER AS $$
DECLARE
    v_state VARCHAR;
    v_eid   UUID;
BEGIN
    v_eid := CASE WHEN TG_OP = 'DELETE' THEN OLD.entry_id ELSE NEW.entry_id END;
    SELECT state INTO v_state FROM journal_entries WHERE id = v_eid;
    IF v_state = 'posted' THEN
        RAISE EXCEPTION 'Attachments of a posted journal entry cannot be changed'
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_entry_attachments_guard ON account_entry_attachments;
CREATE TRIGGER trg_entry_attachments_guard BEFORE INSERT OR UPDATE OR DELETE ON account_entry_attachments
    FOR EACH ROW EXECUTE FUNCTION accounting_attachment_guard();

-- ── Audit log for period lock changes ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS account_audit_log (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    action      VARCHAR(60) NOT NULL,
    details     JSONB,
    user_id     UUID,
    company_id  UUID REFERENCES companies(id) ON DELETE CASCADE,
    branch_id   UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_account_audit_log_time ON account_audit_log (created_at DESC);
