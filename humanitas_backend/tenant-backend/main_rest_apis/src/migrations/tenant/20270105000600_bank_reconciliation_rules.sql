-- ==============================================================================
-- Bank reconciliation rules/models: saved rules that auto-match statement
-- lines to accounts (bank fees, interest, etc.)
-- (featureslist §6 stage 6)
-- Idempotent. No data removed.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS account_reconciliation_rules (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            VARCHAR(200) NOT NULL,
    journal_id      UUID REFERENCES account_journals(id) ON DELETE CASCADE,
    match_label     VARCHAR(300),
    match_ref       VARCHAR(120),
    match_partner   VARCHAR(200),
    match_amount_min NUMERIC(20,2),
    match_amount_max NUMERIC(20,2),
    account_id      UUID NOT NULL REFERENCES account_accounts(id) ON DELETE RESTRICT,
    label           VARCHAR(300) NOT NULL DEFAULT 'Auto-reconciled',
    is_write_off    BOOLEAN NOT NULL DEFAULT true,
    sequence        SMALLINT NOT NULL DEFAULT 0,
    is_active       BOOLEAN NOT NULL DEFAULT true,
    company_id      UUID REFERENCES companies(id) ON DELETE CASCADE,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by      UUID,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_reconciliation_rules_journal
    ON account_reconciliation_rules (journal_id) WHERE is_active;
