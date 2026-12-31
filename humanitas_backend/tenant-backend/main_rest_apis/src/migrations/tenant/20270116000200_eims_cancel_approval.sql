-- ==============================================================================
-- MoR cancellations with an approval step (featureslist §39 Cancellation & Corrections): a company
-- may require that a cancellation at MoR (one document or many) is approved by a second person
-- (eims_settings.cancel_approval). The request keeps the documents, the MoR reason and remark, who
-- asked, who decided and MoR's answer per document. Idempotent; nothing is removed.
-- ==============================================================================
ALTER TABLE eims_settings ADD COLUMN IF NOT EXISTS cancel_approval BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS eims_cancel_requests (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    number        VARCHAR(30),
    invoice_ids   UUID[]       NOT NULL,
    reason_code   SMALLINT     NOT NULL CHECK (reason_code BETWEEN 1 AND 4),
    remark        TEXT,
    state         VARCHAR(20)  NOT NULL DEFAULT 'pending'
                  CHECK (state IN ('pending', 'approved', 'rejected', 'done', 'partly_done', 'failed', 'withdrawn')),
    requested_by  UUID,
    decided_by    UUID,
    decided_at    TIMESTAMPTZ,
    decision_note TEXT,
    result        JSONB,
    company_id    UUID,
    branch_id     UUID,
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_eims_cancel_requests_state ON eims_cancel_requests (state, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_eims_cancel_requests_company_id ON eims_cancel_requests (company_id);
CREATE INDEX IF NOT EXISTS idx_eims_cancel_requests_branch_id ON eims_cancel_requests (branch_id);
CREATE INDEX IF NOT EXISTS idx_eims_cancel_requests_invoices ON eims_cancel_requests USING gin (invoice_ids);
