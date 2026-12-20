-- POS v10: receipt printing, denomination counter, blind close (AGENTS.md rule 5).
-- Idempotent: every statement uses IF NOT EXISTS or exception-swallowing DO blocks.

-- ── Terminal settings ───────────────────────────────────────────────────
-- Receipt paper size (80mm default, also 58mm).
DO $$ BEGIN ALTER TABLE pos_config ADD COLUMN receipt_paper_size VARCHAR(10) NOT NULL DEFAULT '80mm'; EXCEPTION WHEN duplicate_column THEN NULL; END $$;
-- Blind close: cashier enters counted cash without seeing the expected amount.
DO $$ BEGIN ALTER TABLE pos_config ADD COLUMN blind_close BOOLEAN NOT NULL DEFAULT false; EXCEPTION WHEN duplicate_column THEN NULL; END $$;

-- ── Session denomination counts ─────────────────────────────────────────
-- JSONB array of {denomination, count, subtotal} for opening and closing.
DO $$ BEGIN ALTER TABLE pos_session ADD COLUMN opening_denominations JSONB; EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE pos_session ADD COLUMN closing_denominations JSONB; EXCEPTION WHEN duplicate_column THEN NULL; END $$;

-- ── ETB denomination list ───────────────────────────────────────────────
-- Currency denomination catalog. Each row is a note or coin in a currency.
CREATE TABLE IF NOT EXISTS pos_denomination (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    currency_code   VARCHAR(3)    NOT NULL DEFAULT 'ETB',
    label           VARCHAR(20)   NOT NULL,
    value           NUMERIC(20,2) NOT NULL CHECK (value > 0),
    is_coin         BOOLEAN       NOT NULL DEFAULT false,
    sort_order      INTEGER       NOT NULL DEFAULT 0,
    is_active       BOOLEAN       NOT NULL DEFAULT true,
    company_id      UUID,
    branch_id       UUID,
    created_at      TIMESTAMPTZ   NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_pos_denomination_value
    ON pos_denomination (currency_code, value, COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- Seed ETB denominations (notes and coins).
INSERT INTO pos_denomination (currency_code, label, value, is_coin, sort_order)
SELECT v.currency_code, v.label, v.value, v.is_coin, v.sort_order
FROM (VALUES
  ('ETB', '200',   200,    false, 1),
  ('ETB', '100',   100,    false, 2),
  ('ETB', '50',    50,     false, 3),
  ('ETB', '10',    10,     false, 4),
  ('ETB', '5',     5,      false, 5),
  ('ETB', '1',     1,      false, 6),
  ('ETB', '0.50',  0.50,   true,  7),
  ('ETB', '0.25',  0.25,   true,  8),
  ('ETB', '0.10',  0.10,   true,  9),
  ('ETB', '0.05',  0.05,   true,  10)
) AS v(currency_code, label, value, is_coin, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM pos_denomination WHERE currency_code = 'ETB' AND company_id IS NULL);
