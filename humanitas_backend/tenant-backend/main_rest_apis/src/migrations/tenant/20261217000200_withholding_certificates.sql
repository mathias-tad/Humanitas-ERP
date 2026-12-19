-- Withholding tax certificates (EIMS_REFERENCE.md §3 / §6; AGENTS.md rule 28).
--
-- When a buyer pays a B2B vendor bill, the buyer withholds 3% income tax (TWHT) from the payment
-- and submits a withholding receipt to MoR (POST /v1/receipt/withholding). MoR returns an RRN
-- and signed QR. The certificate is the buyer's proof of withholding that the vendor uses for
-- their income tax credit.
--
-- Only B2B transactions with VAT-registered vendors get withholding certificates.
-- TOT2/TOT10 are turnover tax for non-VAT-registered businesses — they are NOT withholdings.
-- B2G uses a different mechanism (50% VAT withholding on the invoice itself).

CREATE TABLE IF NOT EXISTS withholding_certificates (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    certificate_number    VARCHAR(30),

    -- Source: the vendor bill and payment that triggered the withholding
    vendor_bill_id        UUID REFERENCES vendor_bills(id) ON DELETE SET NULL,
    bill_payment_id       UUID,
    vendor_id             UUID,

    -- Vendor (seller) snapshot at time of certificate creation
    vendor_name           VARCHAR(200),
    vendor_tin            VARCHAR(10),
    vendor_vat_number     VARCHAR(20),
    vendor_region         VARCHAR(3),
    vendor_city           VARCHAR(50),

    -- The seller's registered invoice IRN (MoR requires this for the receipt)
    invoice_irn           VARCHAR(100),

    -- Withholding details
    withhold_type         VARCHAR(10)   NOT NULL DEFAULT 'TWHT',
    withhold_rate         NUMERIC(5,2)  NOT NULL DEFAULT 3.00,
    pre_tax_amount        NUMERIC(20,2) NOT NULL DEFAULT 0,
    withholding_amount    NUMERIC(20,2) NOT NULL DEFAULT 0,

    -- MoR submission
    receipt_counter       INT,
    rrn                   VARCHAR(100),
    qr_code               TEXT,
    eims_status           VARCHAR(16)   NOT NULL DEFAULT 'draft'
                          CHECK (eims_status IN ('draft', 'ready', 'pending', 'queued', 'registered', 'refused', 'failed')),
    eims_error_code       VARCHAR(10),
    eims_error_message    VARCHAR(500),
    eims_registered_at    TIMESTAMPTZ,

    currency              VARCHAR(3)    NOT NULL DEFAULT 'ETB',
    exchange_rate         NUMERIC(10,4) NOT NULL DEFAULT 1,
    reason                VARCHAR(200)  DEFAULT 'Income tax withholding on vendor payment',
    manual_receipt_number VARCHAR(50),

    state                 VARCHAR(12)   NOT NULL DEFAULT 'draft'
                          CHECK (state IN ('draft', 'confirmed', 'sent', 'cancelled')),

    certificate_date      DATE          NOT NULL DEFAULT CURRENT_DATE,
    notes                 TEXT,

    company_id            UUID,
    branch_id             UUID,
    created_by            UUID,
    updated_by            UUID,
    created_at            TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at            TIMESTAMPTZ   NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_withholding_cert_bill ON withholding_certificates (vendor_bill_id);
CREATE INDEX IF NOT EXISTS idx_withholding_cert_vendor ON withholding_certificates (vendor_id);
CREATE INDEX IF NOT EXISTS idx_withholding_cert_state ON withholding_certificates (state, eims_status);
CREATE INDEX IF NOT EXISTS idx_withholding_cert_company ON withholding_certificates (company_id, branch_id);

-- The seller's invoice IRN on vendor bills, so the buyer can reference it in withholding receipts.
ALTER TABLE vendor_bills ADD COLUMN IF NOT EXISTS vendor_invoice_irn VARCHAR(100);

-- Withholding counter on the chain state (one per company / source system).
ALTER TABLE eims_chain_state ADD COLUMN IF NOT EXISTS withholding_counter INT NOT NULL DEFAULT 0;

-- Allow WHC in the kind check before inserting (the INSERT would violate the old constraint otherwise).
ALTER TABLE invoice_sequences DROP CONSTRAINT IF EXISTS invoice_sequences_kind_check;
ALTER TABLE invoice_sequences ADD CONSTRAINT invoice_sequences_kind_check
    CHECK (kind IN ('INV', 'CRE', 'DEB', 'PAY', 'BILL', 'BPAY', 'WHC'));

-- Sequence prefix for certificate numbering (idempotent).
INSERT INTO invoice_sequences (kind, prefix, year)
SELECT 'WHC', 'WHC', 0
WHERE NOT EXISTS (SELECT 1 FROM invoice_sequences s WHERE s.kind = 'WHC' AND s.company_id IS NULL AND s.year = 0);
