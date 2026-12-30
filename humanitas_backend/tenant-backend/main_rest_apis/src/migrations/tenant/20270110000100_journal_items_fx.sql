-- Foreign currency on journal items (Accounting multi-currency, Task 1 & 2).
--
-- When an invoice or payment in another currency is posted, the bridge fills
-- `currency` (ISO code) and `amount_currency` (the original amount in that currency)
-- on its receivable/payable and bank/cash lines. The debit and credit stay in ETB.
-- ETB-only lines keep both NULL. FX revaluation reads exactly these.
--
-- Also adds the realised FX gain/loss default accounts (4800 / 6800).

ALTER TABLE journal_items ADD COLUMN IF NOT EXISTS currency        VARCHAR(3);
ALTER TABLE journal_items ADD COLUMN IF NOT EXISTS amount_currency NUMERIC(20,2);
CREATE INDEX IF NOT EXISTS idx_journal_items_currency ON journal_items (currency) WHERE currency IS NOT NULL;

-- Vendor bills need an exchange rate so the bridge can convert to ETB (invoices already have one).
ALTER TABLE vendor_bills ADD COLUMN IF NOT EXISTS exchange_rate NUMERIC(20,6) NOT NULL DEFAULT 1 CHECK (exchange_rate > 0);

-- Foreign exchange gain (income, other) — a new template account.
INSERT INTO account_accounts (code, name, account_type, reconcile, company_id)
SELECT '4800', 'Foreign exchange gain', 'income_other', false, c.company_id
  FROM (SELECT DISTINCT company_id FROM account_accounts) c
 WHERE NOT EXISTS (
   SELECT 1 FROM account_accounts a2
    WHERE a2.code = '4800' AND a2.company_id IS NOT DISTINCT FROM c.company_id
 );
INSERT INTO account_accounts (code, name, account_type, reconcile, company_id)
SELECT '4800', 'Foreign exchange gain', 'income_other', false, NULL
 WHERE NOT EXISTS (SELECT 1 FROM account_accounts WHERE code = '4800' AND company_id IS NULL);

-- Register the realised FX gain/loss defaults for every chart that has the accounts (the unrealised
-- fx_gain / fx_loss defaults, 4920 / 6920, come from the FX revaluation round).
INSERT INTO account_defaults (key, account_id, company_id)
SELECT 'fx_realised_gain', a.id, a.company_id
  FROM account_accounts a
 WHERE a.code = '4800'
   AND NOT EXISTS (
     SELECT 1 FROM account_defaults d
      WHERE d.key = 'fx_realised_gain' AND d.company_id IS NOT DISTINCT FROM a.company_id
   );

INSERT INTO account_defaults (key, account_id, company_id)
SELECT 'fx_realised_loss', a.id, a.company_id
  FROM account_accounts a
 WHERE a.code = '6800'
   AND NOT EXISTS (
     SELECT 1 FROM account_defaults d
      WHERE d.key = 'fx_realised_loss' AND d.company_id IS NOT DISTINCT FROM a.company_id
   );
