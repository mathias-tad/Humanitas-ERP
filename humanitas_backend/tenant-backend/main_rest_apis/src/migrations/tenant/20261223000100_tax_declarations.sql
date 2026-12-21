-- ==============================================================================
-- Tax declarations (featureslist §6): the monthly VAT return and withholding declaration,
-- computed from posted invoices, credit notes, vendor bills and withholding certificates.
--   tax_declarations  one return for a period: the figures as computed when it was saved or
--                     filed, the adjustments typed in (imports with customs declarations, other),
--                     the credit brought forward and carried forward, the MoR reference, and the
--                     settlement entry posted when it was filed (if asked).
-- A filed return does not change (guarded below); setting it back to draft reverses its entry.
-- Idempotent.
-- ==============================================================================
CREATE TABLE IF NOT EXISTS tax_declarations (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kind                    VARCHAR(12) NOT NULL CHECK (kind IN ('vat', 'withholding')),
    period_from             DATE NOT NULL,
    period_to               DATE NOT NULL,
    period_label            VARCHAR(60),
    state                   VARCHAR(10) NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'filed')),
    -- Typed in: imported inputs (customs declarations) and other corrections, by line key.
    adjustments             JSONB NOT NULL DEFAULT '{}'::jsonb,
    credit_brought_forward  NUMERIC(20,2) NOT NULL DEFAULT 0 CHECK (credit_brought_forward >= 0),
    -- The return as computed when saved or filed (lines, totals, documents counted).
    figures                 JSONB NOT NULL DEFAULT '{}'::jsonb,
    amount_payable          NUMERIC(20,2) NOT NULL DEFAULT 0,
    credit_carried_forward  NUMERIC(20,2) NOT NULL DEFAULT 0,
    reference               VARCHAR(120),
    notes                   TEXT,
    settlement_entry_id     UUID REFERENCES journal_entries(id),
    filed_at                TIMESTAMPTZ,
    filed_by                UUID,
    company_id              UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id               UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by              UUID,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_tax_declaration_period CHECK (period_from <= period_to),
    CONSTRAINT chk_tax_declaration_filed CHECK ((state = 'filed') = (filed_at IS NOT NULL))
);
-- One return of a kind per company and period.
CREATE UNIQUE INDEX IF NOT EXISTS uq_tax_declarations_period
    ON tax_declarations (kind, COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid), period_from, period_to);
CREATE INDEX IF NOT EXISTS idx_tax_declarations_kind_period ON tax_declarations (kind, period_to DESC);

-- A filed return is what was sent to MoR: only setting it back to draft (or its reference and
-- notes) may change it.
CREATE OR REPLACE FUNCTION tax_declaration_guard() RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD.state = 'filed' THEN
            RAISE EXCEPTION 'A filed tax declaration cannot be deleted; set it back to draft first';
        END IF;
        RETURN OLD;
    END IF;
    IF OLD.state = 'filed' AND NEW.state = 'filed' AND (
        NEW.figures IS DISTINCT FROM OLD.figures OR NEW.adjustments IS DISTINCT FROM OLD.adjustments
        OR NEW.amount_payable <> OLD.amount_payable OR NEW.credit_carried_forward <> OLD.credit_carried_forward
        OR NEW.credit_brought_forward <> OLD.credit_brought_forward OR NEW.period_from <> OLD.period_from
        OR NEW.period_to <> OLD.period_to OR NEW.kind <> OLD.kind) THEN
        RAISE EXCEPTION 'A filed tax declaration cannot change; set it back to draft first';
    END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_tax_declaration_guard ON tax_declarations;
CREATE TRIGGER trg_tax_declaration_guard BEFORE UPDATE OR DELETE ON tax_declarations
    FOR EACH ROW EXECUTE FUNCTION tax_declaration_guard();
