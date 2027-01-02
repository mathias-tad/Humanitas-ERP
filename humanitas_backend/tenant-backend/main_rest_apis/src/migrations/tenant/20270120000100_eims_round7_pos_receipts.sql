-- E-invoicing round 7: POS final receipts only after MoR's IRN.
-- Idempotent; only adds columns and marks sales made before this round as printed.

-- When the final receipt of a sale was first printed, and how many times (reprints print "COPY").
ALTER TABLE pos_order ADD COLUMN IF NOT EXISTS receipt_printed_at TIMESTAMPTZ;
ALTER TABLE pos_order ADD COLUMN IF NOT EXISTS receipt_print_count INTEGER NOT NULL DEFAULT 0;

-- Sales made before this round were printed at the till: they do not show up as "ready to print".
UPDATE pos_order SET receipt_printed_at = COALESCE(updated_at, created_at, now()), receipt_print_count = GREATEST(receipt_print_count, 1)
 WHERE receipt_printed_at IS NULL AND state <> 'draft';

CREATE INDEX IF NOT EXISTS idx_pos_order_receipt_pending ON pos_order (session_id, date_order)
 WHERE receipt_printed_at IS NULL AND state <> 'draft';
