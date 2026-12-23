-- ==============================================================================
-- Vendor payment batches (featureslist §5 Accounts Payable; Odoo Accounting -> Vendors ->
-- Batch payments): one batch pays several bills, whole or in part, on one date and in one way
-- (bank transfer, cheque, cash ...). Each bill still gets its own payment (BPAY), which names its
-- batch; the batch (BBAT/2026/00001) holds what they share, and its bank file lists them.
-- Cancelling a batch cancels its payments. Every table carries company_id and branch_id
-- (rule 16; triggers in 20261227000101). Idempotent.
-- ==============================================================================

ALTER TABLE invoice_sequences DROP CONSTRAINT IF EXISTS invoice_sequences_kind_check;
ALTER TABLE invoice_sequences ADD CONSTRAINT invoice_sequences_kind_check
    CHECK (kind IN ('INV', 'CRE', 'DEB', 'PAY', 'BILL', 'BPAY', 'WHC', 'BBAT'));
INSERT INTO invoice_sequences (kind, prefix, year)
SELECT 'BBAT', 'BBAT', 0
WHERE NOT EXISTS (SELECT 1 FROM invoice_sequences s WHERE s.kind = 'BBAT' AND s.company_id IS NULL AND s.year = 0);

CREATE TABLE IF NOT EXISTS vendor_payment_batches (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name           VARCHAR(64)   NOT NULL,
    payment_date   DATE          NOT NULL DEFAULT CURRENT_DATE,
    payment_mode   VARCHAR(30)   NOT NULL DEFAULT 'Local Bank Transfer',
    -- The bank's or cheque book's reference for the whole batch.
    reference      VARCHAR(100),
    memo           VARCHAR(255),
    currency       VARCHAR(3)    NOT NULL DEFAULT 'ETB',
    amount_total   NUMERIC(20,2) NOT NULL DEFAULT 0 CHECK (amount_total >= 0),
    bill_count     INTEGER       NOT NULL DEFAULT 0,
    cancelled_at   TIMESTAMPTZ,
    cancel_reason  VARCHAR(500),
    company_id     UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id      UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by     UUID,
    created_at     TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ   NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_vendor_payment_batches_name
    ON vendor_payment_batches (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid), name);
CREATE INDEX IF NOT EXISTS idx_vendor_payment_batches_date ON vendor_payment_batches (payment_date DESC);

ALTER TABLE vendor_bill_payments ADD COLUMN IF NOT EXISTS batch_id UUID REFERENCES vendor_payment_batches(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_vendor_bill_payments_batch ON vendor_bill_payments (batch_id) WHERE batch_id IS NOT NULL;
-- The bills still to pay, by due date (Bills to pay, the cash-out forecast).
CREATE INDEX IF NOT EXISTS idx_vendor_bills_to_pay ON vendor_bills (due_date) WHERE state = 'posted' AND payment_state <> 'paid';
