-- ==============================================================================
-- Point of Sale (POS): terminals, sessions, orders, payments, and restaurant features.
--
-- A POS order is a simplified sales transaction optimized for speed (rule 24.7: MoR receives banker's
-- rounding, half to even). Terminals (pos_config) are assigned to warehouses and branches. Sessions
-- open/close the register with cash reconciliation. Orders may be dine-in, takeaway or delivery for
-- restaurant/hospitality (pos_floor, pos_table). Payment methods include cash, card, Telebirr, bank
-- transfer and customer accounts.
--
-- Company/branch scope (rule 16) is wired by 20261217000101_pos_scope.sql, after these tables exist.
-- POS depends on Products only (module map, rule 30); deliveries and stock updates are added by the
-- POS-Inventory bridge. Idempotent.
-- ==============================================================================

-- POS terminal/register configuration per branch.
CREATE TABLE IF NOT EXISTS pos_config (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name                    VARCHAR(100)  NOT NULL,
    code                    VARCHAR(20),
    branch_id               UUID REFERENCES branches(id) ON DELETE SET NULL,
    warehouse_id            UUID,
    is_active               BOOLEAN       NOT NULL DEFAULT true,
    -- Receipt customization.
    receipt_header          TEXT,
    receipt_footer          TEXT,
    receipt_logo_url        TEXT,
    -- Restaurant mode.
    is_restaurant           BOOLEAN       NOT NULL DEFAULT false,
    -- Cash control.
    allow_discount          BOOLEAN       NOT NULL DEFAULT true,
    max_discount_percent    NUMERIC(5,2)  NOT NULL DEFAULT 100 CHECK (max_discount_percent >= 0 AND max_discount_percent <= 100),
    allow_price_override    BOOLEAN       NOT NULL DEFAULT true,
    allow_refunds           BOOLEAN       NOT NULL DEFAULT true,
    require_customer        BOOLEAN       NOT NULL DEFAULT false,
    -- Tax handling.
    iface_tax_included      BOOLEAN       NOT NULL DEFAULT true,
    -- Receipt numbering.
    receipt_prefix          VARCHAR(10)   NOT NULL DEFAULT 'POS',
    next_receipt_number     INTEGER       NOT NULL DEFAULT 1 CHECK (next_receipt_number > 0),
    -- Allowed payment methods (array of pos_payment_method ids).
    payment_method_ids      UUID[]        NOT NULL DEFAULT '{}',
    company_id              UUID REFERENCES companies(id) ON DELETE SET NULL,
    created_by              UUID,
    updated_by              UUID,
    created_at              TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at              TIMESTAMPTZ   NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_pos_config_code
    ON pos_config (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid), upper(code)) WHERE code IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_pos_config_branch ON pos_config (branch_id) WHERE branch_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_pos_config_active ON pos_config (is_active, branch_id);

-- Payment methods available for POS (cash, card, mobile money, etc.).
CREATE TABLE IF NOT EXISTS pos_payment_method (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name        VARCHAR(100)  NOT NULL,
    type        VARCHAR(20)   NOT NULL CHECK (type IN ('cash', 'card', 'telebirr', 'bank_transfer', 'customer_account', 'other')),
    is_cash_count BOOLEAN     NOT NULL DEFAULT false,
    is_active   BOOLEAN       NOT NULL DEFAULT true,
    sort_order  INTEGER       NOT NULL DEFAULT 0,
    company_id  UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id   UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by  UUID,
    updated_by  UUID,
    created_at  TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ   NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_pos_payment_method_company ON pos_payment_method (company_id);
CREATE INDEX IF NOT EXISTS idx_pos_payment_method_active ON pos_payment_method (is_active, sort_order);

-- POS product categories for touch-screen UI (separate from main catalog categories).
CREATE TABLE IF NOT EXISTS pos_category (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name        VARCHAR(100)  NOT NULL,
    parent_id   UUID REFERENCES pos_category(id) ON DELETE SET NULL,
    color       VARCHAR(7),
    image_url   TEXT,
    sort_order  INTEGER       NOT NULL DEFAULT 0,
    is_active   BOOLEAN       NOT NULL DEFAULT true,
    company_id  UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id   UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by  UUID,
    updated_by  UUID,
    created_at  TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ   NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_pos_category_parent ON pos_category (parent_id) WHERE parent_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_pos_category_active ON pos_category (is_active, sort_order);

-- POS session (register open/close with cash reconciliation).
CREATE TABLE IF NOT EXISTS pos_session (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    config_id           UUID         NOT NULL REFERENCES pos_config(id) ON DELETE RESTRICT,
    user_id             UUID         NOT NULL,
    user_name           VARCHAR(200),
    state               VARCHAR(20)  NOT NULL DEFAULT 'opening' CHECK (state IN ('opening', 'opened', 'closing', 'closed')),
    opening_balance     NUMERIC(20,2) NOT NULL DEFAULT 0,
    closing_balance     NUMERIC(20,2),
    expected_balance    NUMERIC(20,2),
    difference          NUMERIC(20,2),
    opening_notes       TEXT,
    closing_notes       TEXT,
    opened_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),
    closed_at           TIMESTAMPTZ,
    company_id          UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id           UUID REFERENCES branches(id) ON DELETE SET NULL,
    -- Cached totals.
    order_count         INTEGER      NOT NULL DEFAULT 0,
    total_revenue       NUMERIC(20,2) NOT NULL DEFAULT 0,
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_pos_session_config ON pos_session (config_id, opened_at DESC);
CREATE INDEX IF NOT EXISTS idx_pos_session_user ON pos_session (user_id, opened_at DESC);
CREATE INDEX IF NOT EXISTS idx_pos_session_state ON pos_session (state, opened_at DESC);

-- POS orders (each sale at the terminal).
CREATE TABLE IF NOT EXISTS pos_order (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name                    VARCHAR(50)  NOT NULL,
    session_id              UUID REFERENCES pos_session(id) ON DELETE RESTRICT,
    config_id               UUID REFERENCES pos_config(id) ON DELETE RESTRICT,
    user_id                 UUID         NOT NULL,
    customer_id             UUID,
    customer_name           VARCHAR(200),
    state                   VARCHAR(20)  NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'paid', 'done', 'invoiced', 'refunded', 'cancelled')),
    order_type              VARCHAR(20)  NOT NULL DEFAULT 'dine_in' CHECK (order_type IN ('dine_in', 'takeaway', 'delivery')),
    table_id                UUID,
    table_name              VARCHAR(50),
    -- Totals (MoR value fields are decimal 20,2).
    amount_total            NUMERIC(20,2) NOT NULL DEFAULT 0,
    amount_tax              NUMERIC(20,2) NOT NULL DEFAULT 0,
    amount_untaxed          NUMERIC(20,2) NOT NULL DEFAULT 0,
    amount_discount         NUMERIC(20,2) NOT NULL DEFAULT 0,
    amount_paid             NUMERIC(20,2) NOT NULL DEFAULT 0,
    amount_return           NUMERIC(20,2) NOT NULL DEFAULT 0,
    -- Refund handling.
    is_refund               BOOLEAN      NOT NULL DEFAULT false,
    refund_reason           TEXT,
    original_order_id       UUID REFERENCES pos_order(id) ON DELETE SET NULL,
    notes                   TEXT,
    -- E-invoicing integration.
    fiscal_receipt_number   VARCHAR(50),
    date_order              TIMESTAMPTZ  NOT NULL DEFAULT now(),
    company_id              UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id               UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by              UUID,
    updated_by              UUID,
    created_at              TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at              TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_pos_order_name
    ON pos_order (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid), name);
CREATE INDEX IF NOT EXISTS idx_pos_order_session ON pos_order (session_id, date_order DESC);
CREATE INDEX IF NOT EXISTS idx_pos_order_state ON pos_order (state, date_order DESC);
CREATE INDEX IF NOT EXISTS idx_pos_order_customer ON pos_order (customer_id) WHERE customer_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_pos_order_original ON pos_order (original_order_id) WHERE original_order_id IS NOT NULL;

-- POS order lines (items in the basket).
CREATE TABLE IF NOT EXISTS pos_order_line (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id            UUID         NOT NULL REFERENCES pos_order(id) ON DELETE CASCADE,
    product_id          UUID         NOT NULL,
    product_name        VARCHAR(200) NOT NULL,
    sku                 VARCHAR(50),
    quantity            NUMERIC(20,4) NOT NULL DEFAULT 1 CHECK (quantity > 0),
    unit_price          NUMERIC(20,2) NOT NULL CHECK (unit_price >= 0),
    discount_percent    NUMERIC(5,2)  NOT NULL DEFAULT 0 CHECK (discount_percent >= 0 AND discount_percent <= 100),
    discount_amount     NUMERIC(20,2) NOT NULL DEFAULT 0,
    -- Tax snapshot (rule 28).
    tax_code            VARCHAR(10),
    tax_amount          NUMERIC(20,2) NOT NULL DEFAULT 0,
    excise_rate         NUMERIC(5,2)  NOT NULL DEFAULT 0 CHECK (excise_rate >= 0 AND excise_rate <= 500),
    excise_amount       NUMERIC(20,2) NOT NULL DEFAULT 0,
    line_total          NUMERIC(20,2) NOT NULL DEFAULT 0,
    note                TEXT,
    is_reward           BOOLEAN      NOT NULL DEFAULT false,
    company_id          UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id           UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_pos_order_line_order ON pos_order_line (order_id);
CREATE INDEX IF NOT EXISTS idx_pos_order_line_product ON pos_order_line (product_id);

-- POS payments (how the order was paid).
CREATE TABLE IF NOT EXISTS pos_payment (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id            UUID         NOT NULL REFERENCES pos_order(id) ON DELETE CASCADE,
    payment_method_id   UUID REFERENCES pos_payment_method(id) ON DELETE SET NULL,
    payment_method_name VARCHAR(100) NOT NULL,
    amount              NUMERIC(20,2) NOT NULL CHECK (amount >= 0),
    is_change           BOOLEAN      NOT NULL DEFAULT false,
    company_id          UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id           UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_pos_payment_order ON pos_payment (order_id);
CREATE INDEX IF NOT EXISTS idx_pos_payment_method ON pos_payment (payment_method_id) WHERE payment_method_id IS NOT NULL;

-- Cash movements (cash in/out during the session).
CREATE TABLE IF NOT EXISTS pos_cash_move (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id  UUID         NOT NULL REFERENCES pos_session(id) ON DELETE CASCADE,
    user_id     UUID         NOT NULL,
    type        VARCHAR(10)  NOT NULL CHECK (type IN ('in', 'out')),
    amount      NUMERIC(20,2) NOT NULL CHECK (amount > 0),
    reason      TEXT,
    company_id  UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id   UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_pos_cash_move_session ON pos_cash_move (session_id, created_at);

-- Restaurant: floors (dining areas).
CREATE TABLE IF NOT EXISTS pos_floor (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    config_id         UUID REFERENCES pos_config(id) ON DELETE CASCADE,
    name              VARCHAR(100)  NOT NULL,
    background_color  VARCHAR(7)    NOT NULL DEFAULT '#FFFFFF',
    sort_order        INTEGER       NOT NULL DEFAULT 0,
    is_active         BOOLEAN       NOT NULL DEFAULT true,
    company_id        UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id         UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by        UUID,
    updated_by        UUID,
    created_at        TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ   NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_pos_floor_config ON pos_floor (config_id, sort_order);

-- Restaurant: tables.
CREATE TABLE IF NOT EXISTS pos_table (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    floor_id          UUID         NOT NULL REFERENCES pos_floor(id) ON DELETE CASCADE,
    name              VARCHAR(50)  NOT NULL,
    seats             INTEGER      NOT NULL DEFAULT 4 CHECK (seats > 0),
    shape             VARCHAR(20)  NOT NULL DEFAULT 'square' CHECK (shape IN ('square', 'round')),
    position_x        NUMERIC(10,2) NOT NULL DEFAULT 0,
    position_y        NUMERIC(10,2) NOT NULL DEFAULT 0,
    width             NUMERIC(10,2) NOT NULL DEFAULT 100,
    height            NUMERIC(10,2) NOT NULL DEFAULT 100,
    color             VARCHAR(7)   NOT NULL DEFAULT '#FFFFFF',
    active_order_id   UUID REFERENCES pos_order(id) ON DELETE SET NULL,
    state             VARCHAR(20)  NOT NULL DEFAULT 'available' CHECK (state IN ('available', 'occupied', 'reserved')),
    company_id        UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id         UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by        UUID,
    updated_by        UUID,
    created_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_pos_table_floor ON pos_table (floor_id);
CREATE INDEX IF NOT EXISTS idx_pos_table_active_order ON pos_table (active_order_id) WHERE active_order_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_pos_table_state ON pos_table (state);

-- ============================================================================
-- EIMS columns (rule 28): terminal type, transaction type, IRN, QR, MoR status,
-- and line-level EIMS snapshot fields. Added idempotently.
-- ============================================================================

-- Terminal type on pos_config (retail, restaurant, bar, grocery).
DO $$ BEGIN
  ALTER TABLE pos_config ADD COLUMN terminal_type VARCHAR(20) NOT NULL DEFAULT 'retail'
    CHECK (terminal_type IN ('retail', 'restaurant', 'bar', 'grocery'));
EXCEPTION WHEN duplicate_column THEN NULL; END $$;

-- Transaction type and EIMS registration on pos_order.
DO $$ BEGIN ALTER TABLE pos_order ADD COLUMN transaction_type VARCHAR(10) NOT NULL DEFAULT 'B2C'; EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE pos_order ADD COLUMN eims_status VARCHAR(20) NOT NULL DEFAULT 'not_required'; EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE pos_order ADD COLUMN irn VARCHAR(100); EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE pos_order ADD COLUMN qr_code TEXT; EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE pos_order ADD COLUMN previous_irn VARCHAR(100); EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE pos_order ADD COLUMN amount_excise NUMERIC(20,2) NOT NULL DEFAULT 0; EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE pos_order ADD COLUMN amount_vat NUMERIC(20,2) NOT NULL DEFAULT 0; EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE pos_order ADD COLUMN amount_tot NUMERIC(20,2) NOT NULL DEFAULT 0; EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE pos_order ADD COLUMN amount_vat_withheld NUMERIC(20,2) NOT NULL DEFAULT 0; EXCEPTION WHEN duplicate_column THEN NULL; END $$;
-- Buyer snapshot (B2B/B2G need TIN, region, city at time of sale).
DO $$ BEGIN ALTER TABLE pos_order ADD COLUMN buyer_tin VARCHAR(10); EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE pos_order ADD COLUMN buyer_region VARCHAR(100); EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE pos_order ADD COLUMN buyer_city VARCHAR(200); EXCEPTION WHEN duplicate_column THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS idx_pos_order_eims ON pos_order (eims_status) WHERE eims_status NOT IN ('not_required', 'registered');
CREATE INDEX IF NOT EXISTS idx_pos_order_irn ON pos_order (irn) WHERE irn IS NOT NULL;

-- EIMS snapshot fields on pos_order_line (rule 28: snapshot at time of sale).
DO $$ BEGIN ALTER TABLE pos_order_line ADD COLUMN item_code VARCHAR(15); EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE pos_order_line ADD COLUMN invoice_description VARCHAR(100); EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE pos_order_line ADD COLUMN uom_mor_code VARCHAR(10); EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE pos_order_line ADD COLUMN harmonization_code VARCHAR(20); EXCEPTION WHEN duplicate_column THEN NULL; END $$;

-- ============================================================================
-- POS <-> Invoicing / Inventory bridge columns. The bridges write invoice_id
-- and delivery_id when they create the linked documents (rule 30).
-- ============================================================================
DO $$ BEGIN ALTER TABLE pos_order ADD COLUMN invoice_id UUID; EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE pos_order ADD COLUMN delivery_id UUID; EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE pos_order ADD COLUMN invoice_status VARCHAR(10) NOT NULL DEFAULT 'pending' CHECK (invoice_status IN ('pending','done','failed','na')); EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE pos_order ADD COLUMN stock_status VARCHAR(10) NOT NULL DEFAULT 'pending' CHECK (stock_status IN ('pending','done','failed','na')); EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE pos_order ADD COLUMN invoice_error VARCHAR(500); EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE pos_order ADD COLUMN stock_error VARCHAR(500); EXCEPTION WHEN duplicate_column THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS idx_pos_order_invoice ON pos_order (invoice_id) WHERE invoice_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_pos_order_delivery ON pos_order (delivery_id) WHERE delivery_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_pos_order_bridge_status ON pos_order (invoice_status, stock_status) WHERE invoice_status != 'done' OR stock_status != 'done';

-- Partial refunds (v9 item 4): track how much of each line has been refunded so far.
DO $$ BEGIN ALTER TABLE pos_order_line ADD COLUMN refunded_qty NUMERIC(20,4) NOT NULL DEFAULT 0; EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE pos_order_line ADD COLUMN original_line_id UUID; EXCEPTION WHEN duplicate_column THEN NULL; END $$;
