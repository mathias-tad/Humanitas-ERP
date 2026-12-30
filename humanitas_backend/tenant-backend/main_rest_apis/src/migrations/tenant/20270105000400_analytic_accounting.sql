-- ==============================================================================
-- Analytic accounting: plans, analytic accounts and budgets vs actuals.
-- (featureslist §6 stage 8)
-- Idempotent. No data removed.
-- ==============================================================================

-- ── Analytic plans (a company can have multiple, e.g. by cost centre, project, region) ──
CREATE TABLE IF NOT EXISTS account_analytic_plans (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            VARCHAR(120) NOT NULL,
    is_active       BOOLEAN NOT NULL DEFAULT true,
    company_id      UUID REFERENCES companies(id) ON DELETE CASCADE,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by      UUID,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_analytic_plan_name
    ON account_analytic_plans (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid), name);

-- ── Analytic accounts (belong to a plan) ───────────────────────────────────
CREATE TABLE IF NOT EXISTS account_analytic_accounts (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    plan_id         UUID NOT NULL REFERENCES account_analytic_plans(id) ON DELETE CASCADE,
    code            VARCHAR(20),
    name            VARCHAR(200) NOT NULL,
    partner_id      UUID,
    is_active       BOOLEAN NOT NULL DEFAULT true,
    company_id      UUID REFERENCES companies(id) ON DELETE CASCADE,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by      UUID,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_analytic_account_code
    ON account_analytic_accounts (plan_id, COALESCE(code, ''));
CREATE INDEX IF NOT EXISTS idx_analytic_accounts_plan ON account_analytic_accounts (plan_id);

-- ── Analytic distribution on journal items (many-to-many: one item can split across analytic accounts) ──
CREATE TABLE IF NOT EXISTS account_analytic_lines (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    item_id         UUID NOT NULL REFERENCES journal_items(id) ON DELETE CASCADE,
    analytic_id     UUID NOT NULL REFERENCES account_analytic_accounts(id) ON DELETE RESTRICT,
    amount          NUMERIC(20,2) NOT NULL DEFAULT 0,
    percentage      NUMERIC(7,4) NOT NULL DEFAULT 100.0000
        CHECK (percentage > 0 AND percentage <= 100),
    date            DATE NOT NULL,
    ref             VARCHAR(300),
    company_id      UUID REFERENCES companies(id) ON DELETE CASCADE,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_analytic_lines_item ON account_analytic_lines (item_id);
CREATE INDEX IF NOT EXISTS idx_analytic_lines_analytic ON account_analytic_lines (analytic_id);

-- ── Analytic distribution templates (save and reuse a distribution split) ──
CREATE TABLE IF NOT EXISTS account_analytic_distributions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            VARCHAR(200) NOT NULL,
    company_id      UUID REFERENCES companies(id) ON DELETE CASCADE,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS account_analytic_distribution_lines (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    distribution_id UUID NOT NULL REFERENCES account_analytic_distributions(id) ON DELETE CASCADE,
    analytic_id     UUID NOT NULL REFERENCES account_analytic_accounts(id) ON DELETE RESTRICT,
    percentage      NUMERIC(7,4) NOT NULL DEFAULT 100.0000
        CHECK (percentage > 0 AND percentage <= 100),
    sequence        SMALLINT NOT NULL DEFAULT 0
);

-- ── Budgets ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS account_budgets (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            VARCHAR(200) NOT NULL,
    date_from       DATE NOT NULL,
    date_to         DATE NOT NULL,
    state           VARCHAR(10) NOT NULL DEFAULT 'draft'
        CHECK (state IN ('draft', 'confirmed', 'done', 'cancelled')),
    analytic_id     UUID REFERENCES account_analytic_accounts(id) ON DELETE SET NULL,
    company_id      UUID REFERENCES companies(id) ON DELETE CASCADE,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by      UUID,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_budgets_dates ON account_budgets (date_from, date_to);

CREATE TABLE IF NOT EXISTS account_budget_lines (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    budget_id       UUID NOT NULL REFERENCES account_budgets(id) ON DELETE CASCADE,
    account_id      UUID NOT NULL REFERENCES account_accounts(id) ON DELETE RESTRICT,
    analytic_id     UUID REFERENCES account_analytic_accounts(id) ON DELETE SET NULL,
    date_from       DATE NOT NULL,
    date_to         DATE NOT NULL,
    planned_amount  NUMERIC(20,2) NOT NULL DEFAULT 0,
    sequence        SMALLINT NOT NULL DEFAULT 0,
    company_id      UUID REFERENCES companies(id) ON DELETE CASCADE,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_budget_lines_budget ON account_budget_lines (budget_id);
CREATE INDEX IF NOT EXISTS idx_budget_lines_account ON account_budget_lines (account_id);

-- Add analytic_account_id to journal_items for quick single-analytic tagging.
ALTER TABLE journal_items ADD COLUMN IF NOT EXISTS analytic_account_id UUID
    REFERENCES account_analytic_accounts(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_journal_items_analytic ON journal_items (analytic_account_id)
    WHERE analytic_account_id IS NOT NULL;
