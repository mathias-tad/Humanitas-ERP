-- ==============================================================================
-- Accounting round 6: early-payment discounts on customer invoices (the
-- discount accounts and the discount a payment settles).
-- Idempotent. No data removed. Prefix 20270113000400.
-- ==============================================================================

-- ── 1. Chart accounts for early-payment discounts ──────────────────────────
DO $$
DECLARE
  chart_company uuid;
  acct_id uuid;
BEGIN
  FOR chart_company IN
    SELECT DISTINCT company_id FROM account_accounts
    UNION SELECT NULL WHERE EXISTS (SELECT 1 FROM account_accounts WHERE company_id IS NULL)
  LOOP
    -- 6150 Cash discount granted (expense): discount given to customers who pay early
    SELECT id INTO acct_id FROM account_accounts
      WHERE code = '6150' AND company_id IS NOT DISTINCT FROM chart_company;
    IF acct_id IS NULL THEN
      INSERT INTO account_accounts (code, name, account_type, reconcile, company_id)
        VALUES ('6150', 'Cash discount granted', 'expense', false, chart_company)
        ON CONFLICT DO NOTHING
        RETURNING id INTO acct_id;
    END IF;
    IF acct_id IS NOT NULL THEN
      INSERT INTO account_defaults (key, account_id, company_id)
        VALUES ('cash_discount_granted', acct_id, chart_company)
        ON CONFLICT DO NOTHING;
    END IF;

    -- 4810 Cash discount received (income_other): discount from vendors when we pay early
    SELECT id INTO acct_id FROM account_accounts
      WHERE code = '4810' AND company_id IS NOT DISTINCT FROM chart_company;
    IF acct_id IS NULL THEN
      INSERT INTO account_accounts (code, name, account_type, reconcile, company_id)
        VALUES ('4810', 'Cash discount received', 'income_other', false, chart_company)
        ON CONFLICT DO NOTHING
        RETURNING id INTO acct_id;
    END IF;
    IF acct_id IS NOT NULL THEN
      INSERT INTO account_defaults (key, account_id, company_id)
        VALUES ('cash_discount_received', acct_id, chart_company)
        ON CONFLICT DO NOTHING;
    END IF;

  END LOOP;
END $$;

-- ── 2. The early-payment discount a customer payment settles ──────────────
DO $$ BEGIN
  IF to_regclass('public.invoice_payments') IS NOT NULL THEN
    ALTER TABLE invoice_payments ADD COLUMN IF NOT EXISTS discount_amount NUMERIC(20,2) NOT NULL DEFAULT 0;
    ALTER TABLE invoice_payments ADD COLUMN IF NOT EXISTS discount_account_id UUID;
  END IF;
END $$;
