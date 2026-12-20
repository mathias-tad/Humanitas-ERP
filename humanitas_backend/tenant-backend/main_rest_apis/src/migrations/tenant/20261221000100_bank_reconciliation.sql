-- ==============================================================================
-- Bank reconciliation (featureslist §6). Bank (and cash / mobile money) statements, their lines, and
-- the match between a statement line and the journal items on the journal's account.
--
--   bank_statements       one statement of one journal (BNK, CSH, MOB ...): start and end balance.
--   bank_statement_lines  what the bank shows: date, label, reference, signed amount (+ in, - out).
--   bank_reconciliations  statement line <-> journal item on the journal's account. One journal item
--                         is matched once; a line is reconciled when its matches add up to its amount.
--
-- Guards in the database (as for the ledger):
--   * a matched journal item must be on a posted entry and on the account of the statement's journal;
--   * one journal item, one match (unique);
--   * a confirmed statement cannot change: its lines cannot be added, edited, deleted or unmatched.
-- Idempotent. No data is removed.
-- ==============================================================================
CREATE TABLE IF NOT EXISTS bank_statements (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    journal_id      UUID NOT NULL REFERENCES account_journals(id) ON DELETE RESTRICT,
    name            VARCHAR(80) NOT NULL,
    date            DATE NOT NULL,
    balance_start   NUMERIC(20,2) NOT NULL DEFAULT 0,
    balance_end     NUMERIC(20,2) NOT NULL DEFAULT 0,
    state           VARCHAR(12) NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'confirmed')),
    notes           TEXT,
    company_id      UUID REFERENCES companies(id) ON DELETE RESTRICT,
    branch_id       UUID REFERENCES branches(id) ON DELETE RESTRICT,
    created_by      UUID,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    confirmed_at    TIMESTAMPTZ,
    confirmed_by    UUID
);
CREATE INDEX IF NOT EXISTS idx_bank_statements_journal ON bank_statements (journal_id, date DESC);

CREATE TABLE IF NOT EXISTS bank_statement_lines (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    statement_id    UUID NOT NULL REFERENCES bank_statements(id) ON DELETE CASCADE,
    journal_id      UUID NOT NULL REFERENCES account_journals(id) ON DELETE RESTRICT,
    sequence        INTEGER NOT NULL DEFAULT 0,
    date            DATE NOT NULL,
    label           VARCHAR(300) NOT NULL,
    ref             VARCHAR(120),
    partner_name    VARCHAR(200),
    partner_id      UUID REFERENCES contacts(id) ON DELETE RESTRICT,
    amount          NUMERIC(20,2) NOT NULL CHECK (amount <> 0),
    -- Imported lines: date|amount|label|ref|n, so importing the same file twice adds nothing.
    import_key      VARCHAR(400),
    -- The entry posted for the part of the line no journal item covers (bank fees, interest).
    write_off_entry_id UUID REFERENCES journal_entries(id) ON DELETE RESTRICT,
    company_id      UUID REFERENCES companies(id) ON DELETE RESTRICT,
    branch_id       UUID REFERENCES branches(id) ON DELETE RESTRICT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_bank_statement_lines_statement ON bank_statement_lines (statement_id, sequence);
CREATE INDEX IF NOT EXISTS idx_bank_statement_lines_journal_date ON bank_statement_lines (journal_id, date);
CREATE UNIQUE INDEX IF NOT EXISTS uq_bank_statement_lines_import ON bank_statement_lines (journal_id, import_key) WHERE import_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS bank_reconciliations (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    line_id         UUID NOT NULL REFERENCES bank_statement_lines(id) ON DELETE CASCADE,
    journal_item_id UUID NOT NULL REFERENCES journal_items(id) ON DELETE RESTRICT,
    amount          NUMERIC(20,2) NOT NULL,
    company_id      UUID REFERENCES companies(id) ON DELETE RESTRICT,
    branch_id       UUID REFERENCES branches(id) ON DELETE RESTRICT,
    created_by      UUID,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_bank_reconciliations_item ON bank_reconciliations (journal_item_id);
CREATE INDEX IF NOT EXISTS idx_bank_reconciliations_line ON bank_reconciliations (line_id);

-- ── Guards ──────────────────────────────────────────────────────────────────────
-- A line belongs to its statement's journal, and a confirmed statement does not change.
CREATE OR REPLACE FUNCTION bank_statement_line_guard() RETURNS TRIGGER AS $$
DECLARE
    v_state   VARCHAR;
    v_journal UUID;
BEGIN
    SELECT state, journal_id INTO v_state, v_journal FROM bank_statements
     WHERE id = COALESCE(NEW.statement_id, OLD.statement_id);
    IF v_state = 'confirmed' THEN
        -- Only the cascade of a statement delete may pass (and a confirmed statement cannot be deleted).
        RAISE EXCEPTION 'The statement is confirmed; reopen it to change its lines' USING ERRCODE = 'check_violation';
    END IF;
    IF TG_OP <> 'DELETE' THEN
        NEW.journal_id := v_journal;
        RETURN NEW;
    END IF;
    RETURN OLD;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_bank_statement_line_guard ON bank_statement_lines;
CREATE TRIGGER trg_bank_statement_line_guard BEFORE INSERT OR UPDATE OR DELETE ON bank_statement_lines
    FOR EACH ROW EXECUTE FUNCTION bank_statement_line_guard();

CREATE OR REPLACE FUNCTION bank_statement_guard() RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD.state = 'confirmed' THEN
            RAISE EXCEPTION 'A confirmed statement cannot be deleted' USING ERRCODE = 'check_violation';
        END IF;
        RETURN OLD;
    END IF;
    IF OLD.state = 'confirmed' AND NEW.state = 'confirmed' AND (
        NEW.balance_start IS DISTINCT FROM OLD.balance_start OR NEW.balance_end IS DISTINCT FROM OLD.balance_end
        OR NEW.date IS DISTINCT FROM OLD.date OR NEW.journal_id IS DISTINCT FROM OLD.journal_id) THEN
        RAISE EXCEPTION 'The statement is confirmed; reopen it to change it' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_bank_statement_guard ON bank_statements;
CREATE TRIGGER trg_bank_statement_guard BEFORE UPDATE OR DELETE ON bank_statements
    FOR EACH ROW EXECUTE FUNCTION bank_statement_guard();

-- A match is a posted item on the statement journal's account; a confirmed statement keeps its matches.
CREATE OR REPLACE FUNCTION bank_reconciliation_guard() RETURNS TRIGGER AS $$
DECLARE
    v_state    VARCHAR;
    v_account  UUID;
    v_item_acc UUID;
    v_posted   VARCHAR;
BEGIN
    SELECT s.state, j.default_account_id INTO v_state, v_account
      FROM bank_statement_lines l JOIN bank_statements s ON s.id = l.statement_id
      JOIN account_journals j ON j.id = s.journal_id
     WHERE l.id = COALESCE(NEW.line_id, OLD.line_id);
    IF v_state = 'confirmed' THEN
        RAISE EXCEPTION 'The statement is confirmed; reopen it to change its matches' USING ERRCODE = 'check_violation';
    END IF;
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    SELECT i.account_id, e.state INTO v_item_acc, v_posted
      FROM journal_items i JOIN journal_entries e ON e.id = i.entry_id WHERE i.id = NEW.journal_item_id;
    IF v_posted IS DISTINCT FROM 'posted' THEN
        RAISE EXCEPTION 'Only items of posted entries can be matched' USING ERRCODE = 'check_violation';
    END IF;
    IF v_item_acc IS DISTINCT FROM v_account THEN
        RAISE EXCEPTION 'The item is not on the account of this statement''s journal' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_bank_reconciliation_guard ON bank_reconciliations;
CREATE TRIGGER trg_bank_reconciliation_guard BEFORE INSERT OR UPDATE OR DELETE ON bank_reconciliations
    FOR EACH ROW EXECUTE FUNCTION bank_reconciliation_guard();
