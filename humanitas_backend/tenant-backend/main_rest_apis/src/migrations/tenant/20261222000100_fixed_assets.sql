-- ==============================================================================
-- Fixed assets (featureslist §6): asset categories, the asset register, depreciation schedules
-- posted to the ledger, disposals with gain or loss.
--
--   account_asset_categories  how a kind of asset is depreciated and on which accounts
--   account_assets            one asset: cost, method, state, where it came from, its disposal
--   account_asset_lines       its depreciation schedule, one line per month end; a posted line has
--                             its journal entry and never changes
-- Every chart that exists gets the disposal gain and loss accounts, the amortisation accounts and
-- their default keys, so the default-account check keeps passing for existing tenants.
-- Idempotent. No data is removed.
-- ==============================================================================

DO $$
DECLARE
    c RECORD;
    acc RECORD;
BEGIN
    FOR c IN SELECT DISTINCT company_id FROM account_accounts LOOP
        FOR acc IN SELECT * FROM (VALUES
            ('1500', 'Property, plant and equipment', 'asset_fixed'),
            ('1590', 'Accumulated depreciation', 'asset_fixed'),
            ('1600', 'Intangible assets', 'asset_non_current'),
            ('1690', 'Accumulated amortisation', 'asset_non_current'),
            ('4910', 'Gain on disposal of fixed assets', 'income_other'),
            ('6600', 'Depreciation', 'expense_depreciation'),
            ('6610', 'Amortisation', 'expense_depreciation'),
            ('6910', 'Loss on disposal of fixed assets', 'expense')
        ) AS t(code, name, account_type) LOOP
            INSERT INTO account_accounts (code, name, account_type, reconcile, company_id)
            VALUES (acc.code, acc.name, acc.account_type, false, c.company_id)
            ON CONFLICT DO NOTHING;
        END LOOP;

        INSERT INTO account_defaults (key, account_id, company_id)
        SELECT k.key, a.id, c.company_id
          FROM (VALUES ('asset_gain', '4910'), ('asset_loss', '6910')) AS k(key, code)
          JOIN account_accounts a ON a.code = k.code AND a.company_id IS NOT DISTINCT FROM c.company_id
        ON CONFLICT DO NOTHING;
    END LOOP;
END $$;

CREATE TABLE IF NOT EXISTS account_asset_categories (
    id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name                     VARCHAR(120) NOT NULL,
    -- linear: the same amount every month; degressive: a rate on the book value of each year.
    method                   VARCHAR(12)  NOT NULL DEFAULT 'linear' CHECK (method IN ('linear', 'degressive')),
    -- Yearly rate in percent; or a useful life in months (linear: life wins when both are set).
    rate                     NUMERIC(7,3) CHECK (rate IS NULL OR (rate > 0 AND rate <= 100)),
    life_months              INTEGER CHECK (life_months IS NULL OR life_months BETWEEN 1 AND 1200),
    asset_account_id         UUID NOT NULL REFERENCES account_accounts(id),
    depreciation_account_id  UUID NOT NULL REFERENCES account_accounts(id),
    expense_account_id       UUID NOT NULL REFERENCES account_accounts(id),
    journal_id               UUID REFERENCES account_journals(id),
    -- Ethiopian tax preset it was made from (buildings, computers, other ...), for the label only.
    preset                   VARCHAR(40),
    is_active                BOOLEAN NOT NULL DEFAULT true,
    company_id               UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id                UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by               UUID,
    created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_asset_category_basis CHECK (rate IS NOT NULL OR life_months IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_asset_category_name
    ON account_asset_categories (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));

CREATE TABLE IF NOT EXISTS account_assets (
    id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code                     VARCHAR(40)  NOT NULL,
    name                     VARCHAR(200) NOT NULL,
    category_id              UUID NOT NULL REFERENCES account_asset_categories(id),
    state                    VARCHAR(12)  NOT NULL DEFAULT 'draft'
                             CHECK (state IN ('draft', 'running', 'closed', 'disposed', 'cancelled')),
    acquisition_date         DATE NOT NULL,
    -- First day of the first month that is depreciated.
    depreciation_start       DATE NOT NULL,
    cost                     NUMERIC(20,2) NOT NULL CHECK (cost > 0),
    salvage_value            NUMERIC(20,2) NOT NULL DEFAULT 0 CHECK (salvage_value >= 0),
    -- Depreciation already done before the asset entered these books (assets bought earlier).
    opening_depreciation     NUMERIC(20,2) NOT NULL DEFAULT 0 CHECK (opening_depreciation >= 0),
    method                   VARCHAR(12)  NOT NULL CHECK (method IN ('linear', 'degressive')),
    rate                     NUMERIC(7,3) CHECK (rate IS NULL OR (rate > 0 AND rate <= 100)),
    life_months              INTEGER CHECK (life_months IS NULL OR life_months BETWEEN 1 AND 1200),
    quantity                 NUMERIC(20,4) NOT NULL DEFAULT 1 CHECK (quantity > 0),
    serial_number            VARCHAR(120),
    location                 VARCHAR(200),
    custodian_id             UUID,
    custodian_name           VARCHAR(200),
    warranty_until           DATE,
    partner_id               UUID,
    -- Bought on a vendor bill: the bill posts the cost to the asset account (Invoicing bridge).
    vendor_bill_id           UUID,
    vendor_bill_line_id      UUID,
    -- Not from a bill: the acquisition can be posted against another account (bank, payable, equity).
    counterpart_account_id   UUID REFERENCES account_accounts(id),
    acquisition_entry_id     UUID REFERENCES journal_entries(id),
    disposal_date            DATE,
    disposal_type            VARCHAR(10) CHECK (disposal_type IS NULL OR disposal_type IN ('sale', 'scrap')),
    sale_amount              NUMERIC(20,2) CHECK (sale_amount IS NULL OR sale_amount >= 0),
    proceeds_account_id      UUID REFERENCES account_accounts(id),
    disposal_entry_id        UUID REFERENCES journal_entries(id),
    notes                    TEXT,
    company_id               UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id                UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by               UUID,
    created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_asset_basis CHECK (rate IS NOT NULL OR life_months IS NOT NULL),
    CONSTRAINT chk_asset_values CHECK (salvage_value + opening_depreciation <= cost),
    CONSTRAINT chk_asset_disposal CHECK ((state = 'disposed') = (disposal_entry_id IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_account_assets_code
    ON account_assets (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid), code);
-- A bill line becomes at most one live asset.
CREATE UNIQUE INDEX IF NOT EXISTS uq_account_assets_bill_line
    ON account_assets (vendor_bill_line_id) WHERE vendor_bill_line_id IS NOT NULL AND state <> 'cancelled';
CREATE INDEX IF NOT EXISTS idx_account_assets_bill ON account_assets (vendor_bill_id) WHERE vendor_bill_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_account_assets_state ON account_assets (state, category_id);

CREATE TABLE IF NOT EXISTS account_asset_lines (
    id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    asset_id                 UUID NOT NULL REFERENCES account_assets(id) ON DELETE CASCADE,
    sequence                 INTEGER NOT NULL,
    -- Last day of the month the line depreciates.
    date                     DATE NOT NULL,
    amount                   NUMERIC(20,2) NOT NULL CHECK (amount > 0),
    -- Depreciation done after this line, opening depreciation included; and what is left.
    cumulative               NUMERIC(20,2) NOT NULL,
    book_value               NUMERIC(20,2) NOT NULL,
    state                    VARCHAR(10) NOT NULL DEFAULT 'planned' CHECK (state IN ('planned', 'posted', 'cancelled')),
    entry_id                 UUID REFERENCES journal_entries(id),
    company_id               UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id                UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_asset_line_posted CHECK ((state = 'posted') = (entry_id IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_account_asset_lines_month
    ON account_asset_lines (asset_id, date) WHERE state <> 'cancelled';
CREATE INDEX IF NOT EXISTS idx_account_asset_lines_due ON account_asset_lines (state, date);

-- ── Guards (AGENTS.md rule 24: the database refuses what must never happen) ──────────────────

-- A posted depreciation line is history: it is never changed back, re-dated or deleted.
CREATE OR REPLACE FUNCTION account_asset_line_guard() RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD.state = 'posted' THEN
            RAISE EXCEPTION 'A posted depreciation line cannot be deleted';
        END IF;
        RETURN OLD;
    END IF;
    IF OLD.state = 'posted' AND (NEW.state <> 'posted' OR NEW.amount <> OLD.amount OR NEW.date <> OLD.date
                                 OR NEW.entry_id IS DISTINCT FROM OLD.entry_id OR NEW.asset_id <> OLD.asset_id) THEN
        RAISE EXCEPTION 'A posted depreciation line cannot be changed';
    END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_account_asset_line_guard ON account_asset_lines;
CREATE TRIGGER trg_account_asset_line_guard BEFORE UPDATE OR DELETE ON account_asset_lines
    FOR EACH ROW EXECUTE FUNCTION account_asset_line_guard();

-- Once an asset is depreciated in the books, what its schedule is made of no longer changes, and
-- an asset with posted depreciation or a posted acquisition is not deleted.
CREATE OR REPLACE FUNCTION account_asset_guard() RETURNS trigger AS $$
DECLARE
    posted BOOLEAN;
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD.acquisition_entry_id IS NOT NULL OR EXISTS (SELECT 1 FROM account_asset_lines WHERE asset_id = OLD.id AND state = 'posted') THEN
            RAISE EXCEPTION 'An asset with entries in the books cannot be deleted';
        END IF;
        RETURN OLD;
    END IF;
    posted := EXISTS (SELECT 1 FROM account_asset_lines WHERE asset_id = OLD.id AND state = 'posted');
    IF posted AND (NEW.cost <> OLD.cost OR NEW.salvage_value <> OLD.salvage_value OR NEW.opening_depreciation <> OLD.opening_depreciation
                   OR NEW.method <> OLD.method OR NEW.rate IS DISTINCT FROM OLD.rate OR NEW.life_months IS DISTINCT FROM OLD.life_months
                   OR NEW.depreciation_start <> OLD.depreciation_start OR NEW.category_id <> OLD.category_id) THEN
        RAISE EXCEPTION 'The asset is depreciated in the books: its cost, method and category cannot change';
    END IF;
    IF posted AND NEW.state IN ('draft', 'cancelled') THEN
        RAISE EXCEPTION 'The asset is depreciated in the books: it cannot go back to draft or be cancelled';
    END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_account_asset_guard ON account_assets;
CREATE TRIGGER trg_account_asset_guard BEFORE UPDATE OR DELETE ON account_assets
    FOR EACH ROW EXECUTE FUNCTION account_asset_guard();
