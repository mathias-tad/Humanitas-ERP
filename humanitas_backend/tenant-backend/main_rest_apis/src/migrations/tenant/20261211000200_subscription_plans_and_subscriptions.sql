-- ==============================================================================
-- Subscription plans and subscriptions (featureslist §4 "Recurring Invoicing engine"; Odoo
-- Subscriptions). A subscription bills its lines every period through Invoicing (never twice for
-- the same period: uq_subscription_invoice_period); MRR movements are logged per month for the
-- dashboard. Company/branch scope (rule 16): 20261211000201_subscriptions_scope.sql. Idempotent.
-- ==============================================================================

-- Subscription plans: recurrence templates configured in Sales Settings.
CREATE TABLE IF NOT EXISTS subscription_plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(150) NOT NULL,
    recurrence_unit VARCHAR(20) NOT NULL DEFAULT 'month'
        CHECK (recurrence_unit IN ('week', 'month', 'quarter', 'semi_annual', 'year')),
    recurrence_every INTEGER NOT NULL DEFAULT 1 CHECK (recurrence_every >= 1),
    billing_mode VARCHAR(10) NOT NULL DEFAULT 'advance'
        CHECK (billing_mode IN ('advance', 'arrears')),
    minimum_term_months INTEGER NOT NULL DEFAULT 0,
    auto_renew BOOLEAN NOT NULL DEFAULT true,
    renewal_days INTEGER NOT NULL DEFAULT 30,
    invoice_mode VARCHAR(10) NOT NULL DEFAULT 'draft'
        CHECK (invoice_mode IN ('draft', 'post')),
    description TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    company_id UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Subscription number sequences: SUB/YYYY/NNNNN per company and year.
CREATE TABLE IF NOT EXISTS subscription_sequences (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    year INTEGER NOT NULL,
    next_number INTEGER NOT NULL DEFAULT 1,
    company_id UUID REFERENCES companies(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_subscription_sequences_year ON subscription_sequences (
    year, COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid)
);

-- Subscriptions: the recurring billing contract.
CREATE TABLE IF NOT EXISTS subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(30),
    customer_id UUID NOT NULL REFERENCES contacts(id) ON DELETE RESTRICT,
    plan_id UUID REFERENCES subscription_plans(id) ON DELETE SET NULL,
    recurrence_unit VARCHAR(20) NOT NULL DEFAULT 'month'
        CHECK (recurrence_unit IN ('week', 'month', 'quarter', 'semi_annual', 'year')),
    recurrence_every INTEGER NOT NULL DEFAULT 1,
    billing_mode VARCHAR(10) NOT NULL DEFAULT 'advance'
        CHECK (billing_mode IN ('advance', 'arrears')),
    invoice_mode VARCHAR(10) NOT NULL DEFAULT 'draft'
        CHECK (invoice_mode IN ('draft', 'post')),
    state VARCHAR(15) NOT NULL DEFAULT 'draft'
        CHECK (state IN ('draft', 'active', 'paused', 'to_renew', 'closed')),
    start_date DATE NOT NULL,
    end_date DATE,
    next_invoice_date DATE,
    paused_at DATE,
    closed_at DATE,
    close_reason VARCHAR(30)
        CHECK (close_reason IS NULL OR close_reason IN ('end_of_contract', 'customer_request', 'non_payment', 'replaced', 'other')),
    close_note TEXT,
    auto_renew BOOLEAN NOT NULL DEFAULT true,
    renewal_days INTEGER NOT NULL DEFAULT 30,
    minimum_end_date DATE,
    salesperson_id UUID REFERENCES users(id) ON DELETE SET NULL,
    transaction_type VARCHAR(10) NOT NULL DEFAULT 'B2B',
    currency VARCHAR(10) NOT NULL DEFAULT 'ETB',
    payment_terms_days INTEGER NOT NULL DEFAULT 0,
    source_order_id UUID REFERENCES sales_orders(id) ON DELETE SET NULL,
    mrr NUMERIC(18, 2) NOT NULL DEFAULT 0,
    last_invoice_error TEXT,
    company_id UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_subscriptions_state ON subscriptions (state);
CREATE INDEX IF NOT EXISTS idx_subscriptions_next_invoice ON subscriptions (next_invoice_date) WHERE state IN ('active', 'to_renew');
CREATE INDEX IF NOT EXISTS idx_subscriptions_customer ON subscriptions (customer_id);

-- Subscription lines: products billed each period.
CREATE TABLE IF NOT EXISTS subscription_lines (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subscription_id UUID NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
    sequence INTEGER NOT NULL DEFAULT 10,
    display_type VARCHAR(10) CHECK (display_type IS NULL OR display_type IN ('section', 'note')),
    product_id UUID REFERENCES products(id) ON DELETE SET NULL,
    name VARCHAR(200) NOT NULL,
    item_code VARCHAR(15),
    invoice_description VARCHAR(100),
    uom_id UUID,
    unit_code VARCHAR(10),
    nature_of_supply VARCHAR(10),
    harmonization_code VARCHAR(20),
    tax_code VARCHAR(10) NOT NULL DEFAULT 'VAT15',
    excise_rate NUMERIC(6, 2) NOT NULL DEFAULT 0,
    quantity NUMERIC(20, 4) NOT NULL DEFAULT 1,
    unit_price NUMERIC(20, 2) NOT NULL DEFAULT 0,
    discount_percent NUMERIC(6, 2) NOT NULL DEFAULT 0,
    company_id UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_subscription_lines_sub ON subscription_lines (subscription_id);

-- Subscription invoices: maps each generated invoice to its billing period.
CREATE TABLE IF NOT EXISTS subscription_invoices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subscription_id UUID NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
    invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
    period_start DATE NOT NULL,
    period_end DATE NOT NULL,
    is_prorated BOOLEAN NOT NULL DEFAULT false,
    proration_factor NUMERIC(6, 4) NOT NULL DEFAULT 1,
    company_id UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_subscription_invoice_period ON subscription_invoices (
    subscription_id, period_start
);

-- MRR movement log for analytics.
CREATE TABLE IF NOT EXISTS subscription_mrr_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subscription_id UUID NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
    month VARCHAR(7) NOT NULL,
    movement_type VARCHAR(20) NOT NULL
        CHECK (movement_type IN ('new', 'expansion', 'contraction', 'churn', 'reactivation')),
    amount NUMERIC(18, 2) NOT NULL DEFAULT 0,
    company_id UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_subscription_mrr_log_month ON subscription_mrr_log (month);
