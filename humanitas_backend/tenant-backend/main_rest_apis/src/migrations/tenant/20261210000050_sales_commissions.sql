-- ==============================================================================
-- Sales Commission & Representative Performance (featureslist §4). Idempotent.
-- ==============================================================================
CREATE TABLE IF NOT EXISTS sales_commission_plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(150) NOT NULL,
    basis VARCHAR(30) NOT NULL DEFAULT 'invoiced_revenue'
        CHECK (basis IN ('invoiced_revenue', 'paid_revenue', 'gross_margin')),
    period_type VARCHAR(20) NOT NULL DEFAULT 'monthly'
        CHECK (period_type IN ('monthly', 'quarterly')),
    tiers JSONB NOT NULL DEFAULT '[]'::jsonb,
    category_accelerators JSONB NOT NULL DEFAULT '[]'::jsonb,
    active_from DATE,
    active_to DATE,
    is_active BOOLEAN NOT NULL DEFAULT true,
    company_id UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sales_commission_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    plan_id UUID NOT NULL REFERENCES sales_commission_plans(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    quota_amount NUMERIC(18, 2) NOT NULL DEFAULT 0,
    effective_from DATE,
    effective_to DATE,
    company_id UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (plan_id, user_id)
);

CREATE TABLE IF NOT EXISTS sales_order_commission_splits (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL REFERENCES sales_orders(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role_label VARCHAR(80) NOT NULL DEFAULT 'Account Executive',
    split_percent NUMERIC(6, 2) NOT NULL CHECK (split_percent > 0 AND split_percent <= 100),
    company_id UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (order_id, user_id)
);

CREATE TABLE IF NOT EXISTS sales_commission_periods (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    period_key VARCHAR(20) NOT NULL,
    period_type VARCHAR(20) NOT NULL CHECK (period_type IN ('monthly', 'quarterly')),
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
    closed_at TIMESTAMPTZ,
    closed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    company_id UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- One period per key, type, company and branch (a second Compute reuses it).
CREATE UNIQUE INDEX IF NOT EXISTS uq_sales_commission_periods_key ON sales_commission_periods (
    period_key, period_type,
    COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid),
    COALESCE(branch_id, '00000000-0000-0000-0000-000000000000'::uuid)
);

CREATE TABLE IF NOT EXISTS sales_commission_lines (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    period_id UUID NOT NULL REFERENCES sales_commission_periods(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    plan_id UUID REFERENCES sales_commission_plans(id) ON DELETE SET NULL,
    order_id UUID REFERENCES sales_orders(id) ON DELETE SET NULL,
    invoice_id UUID REFERENCES invoices(id) ON DELETE SET NULL,
    source_type VARCHAR(30) NOT NULL DEFAULT 'invoice',
    split_percent NUMERIC(6, 2) NOT NULL DEFAULT 100,
    base_amount NUMERIC(18, 2) NOT NULL DEFAULT 0,
    margin_amount NUMERIC(18, 2),
    accelerator_multiplier NUMERIC(8, 4) NOT NULL DEFAULT 1,
    rate_percent NUMERIC(8, 4) NOT NULL DEFAULT 0,
    commission_amount NUMERIC(18, 2) NOT NULL DEFAULT 0,
    company_id UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sales_commission_payouts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    period_id UUID NOT NULL REFERENCES sales_commission_periods(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    total_base NUMERIC(18, 2) NOT NULL DEFAULT 0,
    total_margin NUMERIC(18, 2) NOT NULL DEFAULT 0,
    quota_amount NUMERIC(18, 2) NOT NULL DEFAULT 0,
    quota_attainment_percent NUMERIC(8, 2) NOT NULL DEFAULT 0,
    commission_amount NUMERIC(18, 2) NOT NULL DEFAULT 0,
    status VARCHAR(20) NOT NULL DEFAULT 'to_pay' CHECK (status IN ('to_pay', 'paid')),
    paid_date DATE,
    payment_reference VARCHAR(120),
    paid_by UUID REFERENCES users(id) ON DELETE SET NULL,
    company_id UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (period_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_sales_commission_lines_period ON sales_commission_lines (period_id, user_id);
CREATE INDEX IF NOT EXISTS idx_sales_order_commission_splits_order ON sales_order_commission_splits (order_id);
