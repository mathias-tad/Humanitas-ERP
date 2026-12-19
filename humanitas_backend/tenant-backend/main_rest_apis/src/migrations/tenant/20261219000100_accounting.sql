-- ==============================================================================
-- Accounting core (featureslist §6): chart of accounts, journals, journal entries and items,
-- settings (start date, lock date, fiscal year end) and default accounts.
--
-- The ledger is protected by the database, not only by the API:
--   * an entry is posted only when it has at least two items and its debits equal its credits;
--   * a posted entry and its items are never changed or deleted (a correction is a reversal entry);
--     the only change allowed on a posted entry is linking the entry that reversed it;
--   * nothing is posted on or before the company's lock date.
-- Partners, branches and accounts used by entries cannot be deleted (RESTRICT): archive them.
-- Scope (rule 16) is in 20261219000101_accounting_scope.sql. Idempotent.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS account_accounts (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code          VARCHAR(20)  NOT NULL,
    name          VARCHAR(200) NOT NULL,
    account_type  VARCHAR(40)  NOT NULL CHECK (account_type IN (
        'asset_cash', 'asset_receivable', 'asset_current', 'asset_prepayments', 'asset_non_current', 'asset_fixed',
        'liability_payable', 'liability_credit_card', 'liability_current', 'liability_non_current',
        'equity', 'equity_unaffected', 'income', 'income_other', 'expense', 'expense_direct_cost',
        'expense_depreciation', 'off_balance')),
    reconcile     BOOLEAN NOT NULL DEFAULT false,
    is_active     BOOLEAN NOT NULL DEFAULT true,
    note          TEXT,
    company_id    UUID REFERENCES companies(id) ON DELETE CASCADE,
    branch_id     UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by    UUID,
    updated_by    UUID,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_account_accounts_code
    ON account_accounts (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid), code);

CREATE TABLE IF NOT EXISTS account_journals (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code                VARCHAR(10)  NOT NULL,
    name                VARCHAR(100) NOT NULL,
    journal_type        VARCHAR(20)  NOT NULL CHECK (journal_type IN ('sale', 'purchase', 'cash', 'bank', 'general')),
    default_account_id  UUID REFERENCES account_accounts(id) ON DELETE SET NULL,
    is_active           BOOLEAN NOT NULL DEFAULT true,
    company_id          UUID REFERENCES companies(id) ON DELETE CASCADE,
    branch_id           UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_account_journals_code
    ON account_journals (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid), code);

-- One row per company (NULL = the chart shared by all companies).
CREATE TABLE IF NOT EXISTS account_settings (
    id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    start_date             DATE NOT NULL,
    lock_date              DATE,
    -- Ethiopian fiscal year ends on Sene 30 (7 July); changeable.
    fiscal_year_end_month  SMALLINT NOT NULL DEFAULT 7 CHECK (fiscal_year_end_month BETWEEN 1 AND 12),
    fiscal_year_end_day    SMALLINT NOT NULL DEFAULT 7 CHECK (fiscal_year_end_day BETWEEN 1 AND 31),
    auto_post              BOOLEAN NOT NULL DEFAULT true,
    company_id             UUID REFERENCES companies(id) ON DELETE CASCADE,
    branch_id              UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_account_settings_company
    ON account_settings (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- Which account a posting rule uses (receivable, payable, vat_output ...), per company.
CREATE TABLE IF NOT EXISTS account_defaults (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    key         VARCHAR(40) NOT NULL,
    account_id  UUID NOT NULL REFERENCES account_accounts(id) ON DELETE RESTRICT,
    company_id  UUID REFERENCES companies(id) ON DELETE CASCADE,
    branch_id   UUID REFERENCES branches(id) ON DELETE SET NULL,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_account_defaults_key
    ON account_defaults (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid), key);

-- Entry numbers per journal and year: SAL/2026/00001.
CREATE TABLE IF NOT EXISTS account_sequences (
    journal_id   UUID NOT NULL REFERENCES account_journals(id) ON DELETE CASCADE,
    year         INTEGER NOT NULL,
    next_number  INTEGER NOT NULL DEFAULT 1,
    company_id   UUID REFERENCES companies(id) ON DELETE CASCADE,
    branch_id    UUID REFERENCES branches(id) ON DELETE SET NULL,
    PRIMARY KEY (journal_id, year)
);

CREATE TABLE IF NOT EXISTS journal_entries (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name               VARCHAR(40),
    journal_id         UUID NOT NULL REFERENCES account_journals(id) ON DELETE RESTRICT,
    entry_date         DATE NOT NULL,
    ref                VARCHAR(300),
    state              VARCHAR(10) NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'posted')),
    partner_id         UUID REFERENCES contacts(id) ON DELETE RESTRICT,
    -- Entries made by a module from one of its documents (invoice, vendor_bill, invoice_payment ...).
    source_model       VARCHAR(40),
    source_id          UUID,
    source_version     VARCHAR(120),
    reversed_entry_id  UUID REFERENCES journal_entries(id) ON DELETE RESTRICT,
    reversed_by_id     UUID REFERENCES journal_entries(id) ON DELETE RESTRICT,
    amount             NUMERIC(20,2) NOT NULL DEFAULT 0,
    posted_at          TIMESTAMPTZ,
    posted_by          UUID,
    company_id         UUID REFERENCES companies(id) ON DELETE RESTRICT,
    branch_id          UUID REFERENCES branches(id) ON DELETE RESTRICT,
    created_by         UUID,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_journal_entries_posted CHECK (state <> 'posted' OR (name IS NOT NULL AND posted_at IS NOT NULL))
);
-- A module's document version has at most one live (posted, not reversed) entry: the bridges rely on it.
CREATE UNIQUE INDEX IF NOT EXISTS ux_journal_entries_source
    ON journal_entries (source_model, source_id, source_version)
    WHERE source_model IS NOT NULL AND reversed_entry_id IS NULL AND reversed_by_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ux_journal_entries_name
    ON journal_entries (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid), name) WHERE name IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_journal_entries_date ON journal_entries (entry_date);
CREATE INDEX IF NOT EXISTS idx_journal_entries_source ON journal_entries (source_model, source_id);

CREATE TABLE IF NOT EXISTS journal_items (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entry_id    UUID NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
    account_id  UUID NOT NULL REFERENCES account_accounts(id) ON DELETE RESTRICT,
    partner_id  UUID REFERENCES contacts(id) ON DELETE RESTRICT,
    label       VARCHAR(300),
    debit       NUMERIC(20,2) NOT NULL DEFAULT 0 CHECK (debit >= 0),
    credit      NUMERIC(20,2) NOT NULL DEFAULT 0 CHECK (credit >= 0),
    tax_code    VARCHAR(10),
    sequence    INTEGER NOT NULL DEFAULT 0,
    company_id  UUID REFERENCES companies(id) ON DELETE RESTRICT,
    branch_id   UUID REFERENCES branches(id) ON DELETE RESTRICT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_journal_items_one_side CHECK ((debit > 0 AND credit = 0) OR (credit > 0 AND debit = 0))
);
CREATE INDEX IF NOT EXISTS idx_journal_items_entry ON journal_items (entry_id);
CREATE INDEX IF NOT EXISTS idx_journal_items_account ON journal_items (account_id);
CREATE INDEX IF NOT EXISTS idx_journal_items_partner ON journal_items (partner_id) WHERE partner_id IS NOT NULL;

-- ── Guards ────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION accounting_entry_guard() RETURNS TRIGGER AS $$
DECLARE
    v_debit  NUMERIC;
    v_credit NUMERIC;
    v_count  INTEGER;
    v_lock   DATE;
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD.state = 'posted' THEN
            RAISE EXCEPTION 'A posted journal entry cannot be deleted; reverse it instead' USING ERRCODE = 'check_violation';
        END IF;
        RETURN OLD;
    END IF;
    IF OLD.state = 'posted' THEN
        -- Only the link to the reversing entry may be set on a posted entry.
        IF (to_jsonb(NEW) - 'reversed_by_id' - 'updated_at') <> (to_jsonb(OLD) - 'reversed_by_id' - 'updated_at') THEN
            RAISE EXCEPTION 'A posted journal entry cannot be changed; reverse it instead' USING ERRCODE = 'check_violation';
        END IF;
        RETURN NEW;
    END IF;
    IF NEW.state = 'posted' THEN
        SELECT COALESCE(SUM(debit), 0), COALESCE(SUM(credit), 0), COUNT(*) INTO v_debit, v_credit, v_count
          FROM journal_items WHERE entry_id = NEW.id;
        IF v_count < 2 OR v_debit <> v_credit OR v_debit = 0 THEN
            RAISE EXCEPTION 'Journal entry is not balanced (debit %, credit %, % lines)', v_debit, v_credit, v_count
                USING ERRCODE = 'check_violation';
        END IF;
        SELECT s.lock_date INTO v_lock FROM account_settings s
         WHERE s.company_id IS NOT DISTINCT FROM NEW.company_id OR s.company_id IS NULL
         ORDER BY (s.company_id IS NULL) LIMIT 1;
        IF v_lock IS NOT NULL AND NEW.entry_date <= v_lock THEN
            RAISE EXCEPTION 'The period up to % is locked', v_lock USING ERRCODE = 'check_violation';
        END IF;
        NEW.amount := v_debit;
    END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_journal_entries_guard ON journal_entries;
CREATE TRIGGER trg_journal_entries_guard BEFORE UPDATE OR DELETE ON journal_entries
    FOR EACH ROW EXECUTE FUNCTION accounting_entry_guard();

-- An entry is created as a draft and posted by an UPDATE (so the balance check sees its items).
CREATE OR REPLACE FUNCTION accounting_entry_insert_guard() RETURNS TRIGGER AS $$
BEGIN
    IF NEW.state = 'posted' THEN
        RAISE EXCEPTION 'Create the entry as a draft, add its items, then post it' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_journal_entries_insert_guard ON journal_entries;
CREATE TRIGGER trg_journal_entries_insert_guard BEFORE INSERT ON journal_entries
    FOR EACH ROW EXECUTE FUNCTION accounting_entry_insert_guard();

CREATE OR REPLACE FUNCTION accounting_item_guard() RETURNS TRIGGER AS $$
DECLARE
    v_state VARCHAR;
BEGIN
    SELECT state INTO v_state FROM journal_entries WHERE id = CASE WHEN TG_OP = 'DELETE' THEN OLD.entry_id ELSE NEW.entry_id END;
    IF v_state = 'posted' THEN
        RAISE EXCEPTION 'Items of a posted journal entry cannot be changed' USING ERRCODE = 'check_violation';
    END IF;
    IF TG_OP = 'UPDATE' AND OLD.entry_id <> NEW.entry_id THEN
        SELECT state INTO v_state FROM journal_entries WHERE id = OLD.entry_id;
        IF v_state = 'posted' THEN
            RAISE EXCEPTION 'Items of a posted journal entry cannot be changed' USING ERRCODE = 'check_violation';
        END IF;
    END IF;
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_journal_items_guard ON journal_items;
CREATE TRIGGER trg_journal_items_guard BEFORE INSERT OR UPDATE OR DELETE ON journal_items
    FOR EACH ROW EXECUTE FUNCTION accounting_item_guard();
