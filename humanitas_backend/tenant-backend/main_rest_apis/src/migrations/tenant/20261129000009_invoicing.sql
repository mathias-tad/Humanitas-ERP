-- ==============================================================================
-- Invoicing: customer invoices, credit notes and payments (featureslist §4 and §39; Odoo
-- Invoicing -> Customers, and more).
--
-- One table holds the three MoR document types a seller issues here: INV (invoice), CRE (credit
-- memo) and DEB (debit memo). Every column the e-invoice needs is here from the first migration
-- (AGENTS.md rule 28, EIMS_REFERENCE.md §3 and §6), with MoR's limits:
--
--   * the buyer is snapshotted on the invoice (legal name 100, TIN 10, VAT number 13, region code,
--     city, sub-city, wereda, phone, email) and each line snapshots the product (item code 15,
--     description 100, MoR unit, tax code, excise, nature of supply, HS code);
--   * a draft has no number; posting gives it the next number of its company (INV/2026/00001,
--     RINV/... for credit notes) and fixes its figures;
--   * the e-invoice columns (counter, previous IRN, IRN, acknowledgement, signed QR, last MoR error,
--     cancellation reason) are filled by e-invoicing (20261129000013_eims.sql) for companies that
--     have it switched on;
--   * once MoR registered an invoice (irn is set) it is a legal document: the trigger below refuses
--     any change to what was registered, and refuses to delete it. Corrections are credit notes.
--
-- Invoicing depends on Products and Contacts (module map, rule 30). Sales builds on it: an
-- invoice made from an order names it in source_model/source_id and origin, and Sales follows the
-- invoice through the invoice.* hooks; Invoicing never reads sales tables.
--
-- Company/branch scope (rule 16) is wired by 20261129000012_invoicing_scope.sql. Idempotent.
-- ==============================================================================

-- Numbering per company and year: INV/2026/00001 (invoices), RINV/2026/00001 (credit notes),
-- DINV/2026/00001 (debit notes), PAY/2026/00001 (payments). The shared (NULL) row gives the prefix.
CREATE TABLE IF NOT EXISTS invoice_sequences (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kind        VARCHAR(10) NOT NULL CHECK (kind IN ('INV', 'CRE', 'DEB', 'PAY')),
    prefix      VARCHAR(20) NOT NULL DEFAULT '',
    year        INTEGER     NOT NULL DEFAULT 0,
    next_number INTEGER     NOT NULL DEFAULT 1 CHECK (next_number > 0),
    company_id  UUID REFERENCES companies(id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_invoice_sequences
    ON invoice_sequences (kind, year, COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid));
INSERT INTO invoice_sequences (kind, prefix, year)
SELECT v.kind, v.prefix, 0 FROM (VALUES ('INV', 'INV'), ('CRE', 'RINV'), ('DEB', 'DINV'), ('PAY', 'PAY')) AS v(kind, prefix)
WHERE NOT EXISTS (SELECT 1 FROM invoice_sequences s WHERE s.kind = v.kind AND s.company_id IS NULL AND s.year = 0);

-- Invoicing settings, per company (the NULL row is shared by every company).
CREATE TABLE IF NOT EXISTS invoicing_settings (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    -- Default payment mode on a new invoice (MoR PaymentDetails.Mode, eims_codes 'payment_mode').
    default_payment_mode  VARCHAR(30) NOT NULL DEFAULT 'CASH',
    default_terms         TEXT,
    -- Printed under the totals ("Bank: CBE 1000..."); never an e-invoice field.
    payment_instructions  TEXT,
    company_id            UUID REFERENCES companies(id) ON DELETE CASCADE,
    branch_id             UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by            UUID,
    updated_by            UUID,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_invoicing_settings_company
    ON invoicing_settings (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid));
INSERT INTO invoicing_settings (default_payment_mode)
SELECT 'CASH' WHERE NOT EXISTS (SELECT 1 FROM invoicing_settings WHERE company_id IS NULL);

CREATE TABLE IF NOT EXISTS invoices (
    id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    -- NULL while draft; the company's next number when posted.
    name                   VARCHAR(64),
    document_type          VARCHAR(3)   NOT NULL DEFAULT 'INV' CHECK (document_type IN ('INV', 'CRE', 'DEB')),
    state                  VARCHAR(10)  NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'posted', 'cancel')),
    payment_state          VARCHAR(12)  NOT NULL DEFAULT 'not_paid'
                               CHECK (payment_state IN ('not_paid', 'partial', 'paid', 'reversed')),
    transaction_type       VARCHAR(3)   NOT NULL DEFAULT 'B2C' CHECK (transaction_type IN ('B2C', 'B2B', 'B2G')),
    customer_id            UUID         NOT NULL REFERENCES contacts(id),
    -- Buyer snapshot (EIMS_REFERENCE.md §3 Buyer).
    customer_name          VARCHAR(100) NOT NULL,
    customer_tin           VARCHAR(10),
    customer_vat_number    VARCHAR(13),
    customer_id_type       VARCHAR(10),
    customer_id_number     VARCHAR(30),
    customer_region_code   VARCHAR(3),
    customer_city          VARCHAR(100),
    customer_subcity       VARCHAR(100),
    customer_wereda        VARCHAR(50),
    customer_phone         VARCHAR(20),
    customer_email         VARCHAR(100),
    currency               VARCHAR(3)   NOT NULL DEFAULT 'ETB',
    exchange_rate          NUMERIC(20,6) NOT NULL DEFAULT 1 CHECK (exchange_rate > 0),
    invoice_date           DATE         NOT NULL DEFAULT CURRENT_DATE,
    due_date               DATE,
    payment_terms_days     INTEGER      NOT NULL DEFAULT 0 CHECK (payment_terms_days BETWEEN 0 AND 365),
    payment_mode           VARCHAR(30)  NOT NULL DEFAULT 'CASH',
    -- Where it came from: a sales order (source_model 'sale_order'), a POS order, the online store...
    source_model           VARCHAR(30),
    source_id              UUID,
    origin                 VARCHAR(100),
    -- Credit and debit notes correct an invoice (MoR RelatedDocument, Reason 200).
    reversed_invoice_id    UUID REFERENCES invoices(id),
    reason                 VARCHAR(200),
    customer_reference     VARCHAR(100),
    contract_number        VARCHAR(100),
    salesperson_id         UUID,
    salesperson_name       VARCHAR(100),
    notes                  TEXT,
    terms                  TEXT,
    -- Figures from the calculation service (MoR value fields are decimal 20,2).
    amount_total_lines     NUMERIC(20,2) NOT NULL DEFAULT 0,
    amount_discount        NUMERIC(20,2) NOT NULL DEFAULT 0,
    amount_excise          NUMERIC(20,2) NOT NULL DEFAULT 0,
    amount_untaxed         NUMERIC(20,2) NOT NULL DEFAULT 0,
    amount_tax             NUMERIC(20,2) NOT NULL DEFAULT 0,
    amount_total           NUMERIC(20,2) NOT NULL DEFAULT 0,
    amount_vat_withheld    NUMERIC(20,2) NOT NULL DEFAULT 0,
    amount_income_withholding NUMERIC(20,2) NOT NULL DEFAULT 0,
    -- What the customer owes: total minus B2G VAT withheld; paid by payments and credit notes.
    amount_due             NUMERIC(20,2) NOT NULL DEFAULT 0,
    amount_paid            NUMERIC(20,2) NOT NULL DEFAULT 0,
    amount_credited        NUMERIC(20,2) NOT NULL DEFAULT 0,
    amount_residual        NUMERIC(20,2) NOT NULL DEFAULT 0,
    totals_stale           BOOLEAN      NOT NULL DEFAULT false,
    posted_at              TIMESTAMPTZ,
    posted_by              UUID,
    cancelled_at           TIMESTAMPTZ,
    cancel_reason          VARCHAR(500),
    -- E-invoicing (EIMS_REFERENCE.md §6 Invoices). 'not_required' when the company has no e-invoicing.
    eims_status            VARCHAR(12)  NOT NULL DEFAULT 'not_required'
                               CHECK (eims_status IN ('not_required', 'pending', 'queued', 'registered', 'failed', 'cancelled')),
    eims_document_number   VARCHAR(100),
    invoice_counter        BIGINT,
    previous_irn           VARCHAR(64),
    related_irn            VARCHAR(100),
    irn                    VARCHAR(64),
    eims_ack_date          TIMESTAMPTZ,
    eims_signed_qr         TEXT,
    eims_error_code        VARCHAR(10),
    eims_error_message     VARCHAR(500),
    eims_cancel_reason_code SMALLINT CHECK (eims_cancel_reason_code IS NULL OR eims_cancel_reason_code BETWEEN 1 AND 4),
    eims_cancel_remark     VARCHAR(200),
    eims_cancelled_at      TIMESTAMPTZ,
    company_id             UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id              UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by             UUID,
    updated_by             UUID,
    created_at             TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at             TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT chk_invoices_posted CHECK (state <> 'posted' OR (name IS NOT NULL AND posted_at IS NOT NULL)),
    CONSTRAINT chk_invoices_note CHECK (document_type = 'INV' OR reversed_invoice_id IS NOT NULL),
    CONSTRAINT chk_invoices_paid CHECK (amount_paid >= 0 AND amount_credited >= 0)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_invoices_name
    ON invoices (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name)) WHERE name IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_invoices_irn ON invoices (irn) WHERE irn IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_invoices_state ON invoices (state, invoice_date DESC);
CREATE INDEX IF NOT EXISTS idx_invoices_customer ON invoices (customer_id);
CREATE INDEX IF NOT EXISTS idx_invoices_source ON invoices (source_model, source_id) WHERE source_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_invoices_reversed ON invoices (reversed_invoice_id) WHERE reversed_invoice_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_invoices_due ON invoices (due_date) WHERE state = 'posted' AND payment_state IN ('not_paid', 'partial');

CREATE TABLE IF NOT EXISTS invoice_lines (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_id          UUID         NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
    sequence            INTEGER      NOT NULL DEFAULT 10,
    display_type        VARCHAR(10)  CHECK (display_type IS NULL OR display_type IN ('section', 'note')),
    product_id          UUID REFERENCES products(id),
    name                TEXT         NOT NULL DEFAULT '',
    -- Snapshot of the product (rule 28).
    item_code           VARCHAR(15),
    invoice_description VARCHAR(100),
    uom_id              UUID,
    unit_code           VARCHAR(20),
    nature_of_supply    VARCHAR(10),
    harmonization_code  VARCHAR(15),
    tax_code            VARCHAR(5)   CHECK (tax_code IS NULL OR tax_code IN ('VAT15', 'VAT0', 'VATEX', 'TOT2', 'TOT10')),
    excise_rate         NUMERIC(7,4) NOT NULL DEFAULT 0 CHECK (excise_rate >= 0 AND excise_rate <= 500),
    quantity            NUMERIC(20,4) NOT NULL DEFAULT 0,
    unit_price          NUMERIC(20,2) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
    discount_percent    NUMERIC(7,4) NOT NULL DEFAULT 0 CHECK (discount_percent >= 0 AND discount_percent <= 100),
    line_total          NUMERIC(20,2) NOT NULL DEFAULT 0,
    discount_amount     NUMERIC(20,2) NOT NULL DEFAULT 0,
    excise_amount       NUMERIC(20,2) NOT NULL DEFAULT 0,
    pre_tax_value       NUMERIC(20,2) NOT NULL DEFAULT 0,
    tax_amount          NUMERIC(20,2) NOT NULL DEFAULT 0,
    total               NUMERIC(20,2) NOT NULL DEFAULT 0,
    -- The line it bills (a sales order line, a POS line...) and the line a credit note corrects.
    source_line_id      UUID,
    reversed_line_id    UUID REFERENCES invoice_lines(id),
    company_id          UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id           UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT chk_invoice_lines_product CHECK (
        display_type IS NOT NULL OR (product_id IS NOT NULL AND quantity > 0 AND tax_code IS NOT NULL)
    )
);
CREATE INDEX IF NOT EXISTS idx_invoice_lines_invoice ON invoice_lines (invoice_id, sequence);
CREATE INDEX IF NOT EXISTS idx_invoice_lines_source ON invoice_lines (source_line_id) WHERE source_line_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_invoice_lines_product ON invoice_lines (product_id) WHERE product_id IS NOT NULL;

-- Money received against one invoice (MoR sales receipt, CRV). Cancelling keeps the row.
CREATE TABLE IF NOT EXISTS invoice_payments (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name                VARCHAR(64)  NOT NULL,
    invoice_id          UUID         NOT NULL REFERENCES invoices(id),
    state               VARCHAR(10)  NOT NULL DEFAULT 'posted' CHECK (state IN ('posted', 'cancelled')),
    payment_date        DATE         NOT NULL DEFAULT CURRENT_DATE,
    amount              NUMERIC(20,2) NOT NULL CHECK (amount > 0),
    currency            VARCHAR(3)   NOT NULL DEFAULT 'ETB',
    -- MoR TransactionDetails (EIMS_REFERENCE.md §3 Sales receipt).
    payment_mode        VARCHAR(30)  NOT NULL DEFAULT 'CASH',
    transaction_number  VARCHAR(100),
    cheque_number       VARCHAR(50),
    bank_name           VARCHAR(100),
    account_number      VARCHAR(50),
    collector_name      VARCHAR(100),
    memo                VARCHAR(255),
    -- Balance before and after this payment, as the receipt states them.
    balance_before      NUMERIC(20,2) NOT NULL DEFAULT 0,
    remaining_amount    NUMERIC(20,2) NOT NULL DEFAULT 0,
    coverage            VARCHAR(7)   NOT NULL DEFAULT 'PARTIAL' CHECK (coverage IN ('FULL', 'PARTIAL')),
    -- E-invoicing receipt (filled by e-invoicing for registered invoices).
    eims_status         VARCHAR(12)  NOT NULL DEFAULT 'not_required'
                            CHECK (eims_status IN ('not_required', 'pending', 'queued', 'registered', 'failed')),
    receipt_counter     BIGINT,
    rrn                 VARCHAR(64),
    eims_error_code     VARCHAR(10),
    eims_error_message  VARCHAR(500),
    cancelled_at        TIMESTAMPTZ,
    cancel_reason       VARCHAR(500),
    company_id          UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id           UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by          UUID,
    updated_by          UUID,
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_invoice_payments_name
    ON invoice_payments (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));
CREATE INDEX IF NOT EXISTS idx_invoice_payments_invoice ON invoice_payments (invoice_id, payment_date);

-- ------------------------------------------------------------------------------
-- Registered documents are immutable (EIMS_REFERENCE.md §5.2). Once MoR returned an IRN, only
-- what happens after registration may change: payments and credits, the e-invoice status (a
-- cancellation at MoR) and the bookkeeping columns. Deleting a posted invoice is never allowed.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION trg_invoices_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD.state <> 'draft' OR OLD.name IS NOT NULL THEN
            RAISE EXCEPTION 'A posted or cancelled invoice cannot be deleted (%)', COALESCE(OLD.name, OLD.id::text)
                USING ERRCODE = 'check_violation';
        END IF;
        RETURN OLD;
    END IF;
    IF OLD.irn IS NOT NULL AND (
           NEW.irn IS DISTINCT FROM OLD.irn OR NEW.name IS DISTINCT FROM OLD.name
        OR NEW.document_type IS DISTINCT FROM OLD.document_type OR NEW.transaction_type IS DISTINCT FROM OLD.transaction_type
        OR NEW.customer_id IS DISTINCT FROM OLD.customer_id OR NEW.customer_name IS DISTINCT FROM OLD.customer_name
        OR NEW.customer_tin IS DISTINCT FROM OLD.customer_tin OR NEW.currency IS DISTINCT FROM OLD.currency
        OR NEW.company_id IS DISTINCT FROM OLD.company_id
        OR NEW.exchange_rate IS DISTINCT FROM OLD.exchange_rate OR NEW.invoice_date IS DISTINCT FROM OLD.invoice_date
        OR NEW.amount_total IS DISTINCT FROM OLD.amount_total OR NEW.amount_tax IS DISTINCT FROM OLD.amount_tax
        OR NEW.amount_untaxed IS DISTINCT FROM OLD.amount_untaxed OR NEW.amount_discount IS DISTINCT FROM OLD.amount_discount
        OR NEW.amount_excise IS DISTINCT FROM OLD.amount_excise OR NEW.amount_vat_withheld IS DISTINCT FROM OLD.amount_vat_withheld
        OR NEW.invoice_counter IS DISTINCT FROM OLD.invoice_counter OR NEW.previous_irn IS DISTINCT FROM OLD.previous_irn
        OR NEW.related_irn IS DISTINCT FROM OLD.related_irn OR NEW.eims_signed_qr IS DISTINCT FROM OLD.eims_signed_qr
        OR NEW.eims_ack_date IS DISTINCT FROM OLD.eims_ack_date OR NEW.reversed_invoice_id IS DISTINCT FROM OLD.reversed_invoice_id
        OR (NEW.state IS DISTINCT FROM OLD.state AND NOT (NEW.state = 'cancel' AND NEW.eims_status = 'cancelled'))
    ) THEN
        RAISE EXCEPTION 'Invoice % is registered with MoR (IRN %) and cannot be changed; issue a credit note', OLD.name, OLD.irn
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_invoices_guard ON invoices;
CREATE TRIGGER trg_invoices_guard BEFORE UPDATE OR DELETE ON invoices FOR EACH ROW EXECUTE FUNCTION trg_invoices_guard();

-- Lines change only while their invoice is a draft (scope columns may still follow the invoice).
CREATE OR REPLACE FUNCTION trg_invoice_lines_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    st text;
BEGIN
    SELECT state INTO st FROM invoices WHERE id = COALESCE(NEW.invoice_id, OLD.invoice_id);
    IF st IS NULL OR st = 'draft' THEN
        RETURN COALESCE(NEW, OLD);
    END IF;
    IF TG_OP = 'UPDATE' AND (to_jsonb(NEW) - ARRAY['company_id', 'branch_id', 'updated_at']) = (to_jsonb(OLD) - ARRAY['company_id', 'branch_id', 'updated_at']) THEN
        RETURN NEW;
    END IF;
    RAISE EXCEPTION 'The lines of a posted invoice cannot be changed; reset it to draft or issue a credit note'
        USING ERRCODE = 'check_violation';
END $$;
DROP TRIGGER IF EXISTS trg_invoice_lines_guard ON invoice_lines;
CREATE TRIGGER trg_invoice_lines_guard BEFORE INSERT OR UPDATE OR DELETE ON invoice_lines FOR EACH ROW EXECUTE FUNCTION trg_invoice_lines_guard();

-- A payment's figures never change; it is cancelled instead (and never once MoR registered its receipt).
CREATE OR REPLACE FUNCTION trg_invoice_payments_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'Payments are cancelled, never deleted' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.amount IS DISTINCT FROM OLD.amount OR NEW.invoice_id IS DISTINCT FROM OLD.invoice_id
       OR NEW.payment_date IS DISTINCT FROM OLD.payment_date OR NEW.name IS DISTINCT FROM OLD.name THEN
        RAISE EXCEPTION 'A payment cannot be changed; cancel it and register it again' USING ERRCODE = 'check_violation';
    END IF;
    IF OLD.rrn IS NOT NULL AND NEW.state = 'cancelled' THEN
        RAISE EXCEPTION 'Payment % has a MoR receipt (RRN %) and cannot be cancelled', OLD.name, OLD.rrn USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_invoice_payments_guard ON invoice_payments;
CREATE TRIGGER trg_invoice_payments_guard BEFORE UPDATE OR DELETE ON invoice_payments FOR EACH ROW EXECUTE FUNCTION trg_invoice_payments_guard();
