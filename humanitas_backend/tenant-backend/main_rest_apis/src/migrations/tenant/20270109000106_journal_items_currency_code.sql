-- FX revaluation (featureslist §6): the foreign currency of a journal line as its ISO code, so the rate
-- comes from currency_exchange_rates (Sales -> Settings -> Exchange rates). The UUID columns added in
-- 20270105000300 had no currency table behind them and nothing fills them; they stay, unused.
ALTER TABLE journal_items ADD COLUMN IF NOT EXISTS currency VARCHAR(3);
ALTER TABLE account_accounts ADD COLUMN IF NOT EXISTS currency VARCHAR(3);
CREATE INDEX IF NOT EXISTS idx_journal_items_foreign ON journal_items (account_id, currency) WHERE currency IS NOT NULL;
