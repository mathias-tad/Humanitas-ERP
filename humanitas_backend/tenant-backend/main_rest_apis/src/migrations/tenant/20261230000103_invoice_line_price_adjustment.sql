-- A credit note line can credit an amount instead of units (a price adjustment: the goods stay with
-- the customer). Such lines take no units back: stock, returns, order quantities and margin costs
-- leave them out; the amount still counts against what is left to credit on the invoice line.
ALTER TABLE invoice_lines ADD COLUMN IF NOT EXISTS price_adjustment BOOLEAN NOT NULL DEFAULT false;
