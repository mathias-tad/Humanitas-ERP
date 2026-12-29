-- Down payments on sales orders: a fixed amount or a percentage of the order total,
-- invoiced before delivery and deducted on the final invoice (featureslist §4).
-- Idempotent: safe to run twice.

-- A down payment line on the invoice: marks the invoice line as a down payment so the
-- final invoice can deduct what was already paid.
ALTER TABLE invoice_lines
  ADD COLUMN IF NOT EXISTS is_downpayment BOOLEAN NOT NULL DEFAULT false;

-- Track down payment invoices linked to a sales order.
CREATE TABLE IF NOT EXISTS sales_order_down_payments (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id        UUID         NOT NULL REFERENCES sales_orders(id) ON DELETE CASCADE,
    invoice_id      UUID         NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
    dp_type         VARCHAR(10)  NOT NULL CHECK (dp_type IN ('fixed', 'percentage')),
    dp_value        NUMERIC(20,4) NOT NULL CHECK (dp_value > 0),
    dp_amount       NUMERIC(20,2) NOT NULL CHECK (dp_amount > 0),
    product_id      UUID REFERENCES products(id),
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by      UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT uq_sales_dp_order_invoice UNIQUE (order_id, invoice_id)
);
CREATE INDEX IF NOT EXISTS idx_sales_dp_order ON sales_order_down_payments (order_id);
CREATE INDEX IF NOT EXISTS idx_sales_dp_invoice ON sales_order_down_payments (invoice_id);

-- Sales order revision tracking.
ALTER TABLE sales_orders
  ADD COLUMN IF NOT EXISTS revision      INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS revised_at    TIMESTAMPTZ;

-- Carrier tracking on deliveries (carrier interface §4).
CREATE TABLE IF NOT EXISTS sales_carriers (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            VARCHAR(150) NOT NULL,
    code            VARCHAR(50)  NOT NULL,
    carrier_type    VARCHAR(30)  NOT NULL DEFAULT 'local' CHECK (carrier_type IN ('local', 'dhl', 'fedex', 'ups', 'other')),
    is_active       BOOLEAN      NOT NULL DEFAULT true,
    tracking_url    TEXT,
    config          JSONB        NOT NULL DEFAULT '{}',
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by      UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_sales_carriers_code
  ON sales_carriers (code, COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- Shipment tracking on delivery transfers.
DO $$ BEGIN
  IF to_regclass('inventory_transfers') IS NOT NULL THEN
    ALTER TABLE inventory_transfers
      ADD COLUMN IF NOT EXISTS carrier_id       UUID REFERENCES sales_carriers(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS tracking_number  VARCHAR(100),
      ADD COLUMN IF NOT EXISTS tracking_url     TEXT;
  END IF;
END $$;

-- Customer portal tokens for quote acceptance.
CREATE TABLE IF NOT EXISTS sales_portal_tokens (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id        UUID         NOT NULL REFERENCES sales_orders(id) ON DELETE CASCADE,
    token           VARCHAR(64)  NOT NULL UNIQUE,
    tenant_slug     VARCHAR(100),
    expires_at      TIMESTAMPTZ  NOT NULL,
    used_at         TIMESTAMPTZ,
    signer_name     VARCHAR(200),
    signer_ip       VARCHAR(45),
    signature_data  TEXT,
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_portal_tokens_order ON sales_portal_tokens (order_id);
CREATE INDEX IF NOT EXISTS idx_portal_tokens_token ON sales_portal_tokens (token);

-- Payment provider interface: a provider is telebirr, M-Pesa, card, etc.
CREATE TABLE IF NOT EXISTS payment_providers (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            VARCHAR(100) NOT NULL,
    code            VARCHAR(30)  NOT NULL UNIQUE,
    provider_type   VARCHAR(30)  NOT NULL CHECK (provider_type IN ('telebirr', 'mpesa', 'card', 'bank', 'other')),
    is_active       BOOLEAN      NOT NULL DEFAULT true,
    is_test         BOOLEAN      NOT NULL DEFAULT false,
    config          JSONB        NOT NULL DEFAULT '{}',
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by      UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- Portal payment transactions.
CREATE TABLE IF NOT EXISTS portal_payment_transactions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider_id     UUID         NOT NULL REFERENCES payment_providers(id),
    order_id        UUID         REFERENCES sales_orders(id) ON DELETE SET NULL,
    invoice_id      UUID         REFERENCES invoices(id) ON DELETE SET NULL,
    amount          NUMERIC(20,2) NOT NULL CHECK (amount > 0),
    currency        VARCHAR(3)   NOT NULL DEFAULT 'ETB',
    state           VARCHAR(20)  NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'processing', 'done', 'failed', 'cancelled')),
    provider_ref    VARCHAR(200),
    error_message   TEXT,
    metadata        JSONB        NOT NULL DEFAULT '{}',
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_portal_payments_order ON portal_payment_transactions (order_id) WHERE order_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_portal_payments_state ON portal_payment_transactions (state);

-- Multi-currency exchange rates.
CREATE TABLE IF NOT EXISTS currency_exchange_rates (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    from_currency   VARCHAR(3)   NOT NULL,
    to_currency     VARCHAR(3)   NOT NULL,
    rate            NUMERIC(20,10) NOT NULL CHECK (rate > 0),
    rate_date       DATE         NOT NULL,
    source          VARCHAR(50)  NOT NULL DEFAULT 'manual',
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by      UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);
ALTER TABLE currency_exchange_rates ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
-- One rate per pair and day for each company (an expression needs a unique index, not a constraint).
CREATE UNIQUE INDEX IF NOT EXISTS uq_exchange_rate
  ON currency_exchange_rates (from_currency, to_currency, rate_date, COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid));
CREATE INDEX IF NOT EXISTS idx_exchange_rates_pair ON currency_exchange_rates (from_currency, to_currency, rate_date DESC);

-- Regional tax rules: compound, multi-component taxes.
CREATE TABLE IF NOT EXISTS sales_tax_rules (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            VARCHAR(100) NOT NULL,
    code            VARCHAR(30)  NOT NULL,
    tax_type        VARCHAR(20)  NOT NULL CHECK (tax_type IN ('vat', 'gst', 'state', 'excise', 'service', 'withholding', 'compound', 'group')),
    rate            NUMERIC(10,4) NOT NULL DEFAULT 0,
    active          BOOLEAN      NOT NULL DEFAULT true,
    is_compound     BOOLEAN      NOT NULL DEFAULT false,
    is_group        BOOLEAN      NOT NULL DEFAULT false,
    region          VARCHAR(50),
    country_code    VARCHAR(3),
    applies_to      VARCHAR(20)  NOT NULL DEFAULT 'sale' CHECK (applies_to IN ('sale', 'purchase', 'both')),
    include_in_price BOOLEAN     NOT NULL DEFAULT false,
    sequence        INTEGER      NOT NULL DEFAULT 10,
    parent_id       UUID REFERENCES sales_tax_rules(id) ON DELETE SET NULL,
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by      UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_sales_tax_rules_code
  ON sales_tax_rules (code, COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- Tax rule components for compound/group taxes.
CREATE TABLE IF NOT EXISTS sales_tax_rule_components (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tax_rule_id     UUID         NOT NULL REFERENCES sales_tax_rules(id) ON DELETE CASCADE,
    child_tax_id    UUID         NOT NULL REFERENCES sales_tax_rules(id) ON DELETE CASCADE,
    sequence        INTEGER      NOT NULL DEFAULT 10,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT uq_tax_rule_component UNIQUE (tax_rule_id, child_tax_id)
);
ALTER TABLE sales_tax_rule_components ADD COLUMN IF NOT EXISTS company_id UUID REFERENCES companies(id) ON DELETE SET NULL;
ALTER TABLE sales_tax_rule_components ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES branches(id) ON DELETE SET NULL;

-- Phone order capture from VoIP.
CREATE TABLE IF NOT EXISTS sales_phone_orders (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    call_id         UUID,
    order_id        UUID REFERENCES sales_orders(id) ON DELETE SET NULL,
    caller_name     VARCHAR(200),
    caller_phone    VARCHAR(50),
    transcript      TEXT,
    notes           TEXT,
    ai_draft        JSONB,
    state           VARCHAR(20)  NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'confirmed', 'converted', 'cancelled')),
    company_id      UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by      UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_phone_orders_call ON sales_phone_orders (call_id) WHERE call_id IS NOT NULL;
