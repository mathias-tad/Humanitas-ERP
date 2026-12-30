-- ==============================================================================
-- Multi-currency support: currency on journal items, FX revaluation entries,
-- payment terms with early-payment discounts.
-- (featureslist §6 stage 5)
-- Idempotent. No data removed.
-- ==============================================================================

-- ── Currency on accounts and journal items ──────────────────────────────────
ALTER TABLE account_accounts ADD COLUMN IF NOT EXISTS currency_id UUID;
ALTER TABLE journal_items ADD COLUMN IF NOT EXISTS amount_currency NUMERIC(20,2);
ALTER TABLE journal_items ADD COLUMN IF NOT EXISTS currency_id UUID;

-- ── Account settings: default currency ──────────────────────────────────────
ALTER TABLE account_settings ADD COLUMN IF NOT EXISTS currency_id UUID;

-- ── FX revaluation entries ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS account_fx_revaluations (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    date            DATE NOT NULL,
    rate_date       DATE NOT NULL,
    state           VARCHAR(10) NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'posted')),
    entry_id        UUID REFERENCES journal_entries(id) ON DELETE SET NULL,
    gain_amount     NUMERIC(20,2) NOT NULL DEFAULT 0,
    loss_amount     NUMERIC(20,2) NOT NULL DEFAULT 0,
    details         JSONB,
    company_id      UUID REFERENCES companies(id) ON DELETE CASCADE,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by      UUID,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_fx_revaluations_date ON account_fx_revaluations (date);

-- ── Payment terms ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS account_payment_terms (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            VARCHAR(120) NOT NULL,
    -- Days from invoice date.
    due_days        INTEGER NOT NULL DEFAULT 30 CHECK (due_days >= 0),
    -- Early-payment discount: pay within discount_days for a discount_percent off.
    discount_days   INTEGER CHECK (discount_days IS NULL OR discount_days >= 0),
    discount_percent NUMERIC(5,2) CHECK (discount_percent IS NULL OR (discount_percent > 0 AND discount_percent <= 100)),
    is_active       BOOLEAN NOT NULL DEFAULT true,
    company_id      UUID REFERENCES companies(id) ON DELETE CASCADE,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_payment_terms_name
    ON account_payment_terms (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid), name);
