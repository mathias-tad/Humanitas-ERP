-- CRM round 6: duplicate detection (fuzzystrmatch + soundex index), company hierarchy (relax parent
-- constraint), customer health scores. Idempotent.

-- Phonetic matching for duplicate detection
CREATE EXTENSION IF NOT EXISTS fuzzystrmatch;

-- Allow company→company hierarchy (holding → subsidiary → branch office) while keeping self-reference check.
ALTER TABLE contacts DROP CONSTRAINT IF EXISTS chk_contacts_parent;
ALTER TABLE contacts ADD CONSTRAINT chk_contacts_parent CHECK (parent_id IS NULL OR parent_id <> id);

-- Soundex index for phonetic name matching in duplicate detection
CREATE INDEX IF NOT EXISTS idx_contacts_soundex_name ON contacts (soundex(name)) WHERE is_active;

-- Customer health scores: one row per customer, upserted on recalculation.
CREATE TABLE IF NOT EXISTS crm_customer_health_scores (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    contact_id    UUID NOT NULL REFERENCES contacts(id),
    overall_score NUMERIC(5,2) NOT NULL DEFAULT 0,
    risk_level    VARCHAR(20) NOT NULL DEFAULT 'unknown',
    factors       JSONB NOT NULL DEFAULT '[]'::jsonb,
    calculated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    calculated_by UUID REFERENCES users(id),
    company_id    UUID,
    branch_id     UUID,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_health_score_contact UNIQUE (contact_id)
);
CREATE INDEX IF NOT EXISTS idx_health_scores_risk ON crm_customer_health_scores (risk_level);
CREATE INDEX IF NOT EXISTS idx_health_scores_score ON crm_customer_health_scores (overall_score);

-- The approved discount applied to a deal, so the same approval can't discount it twice.
ALTER TABLE crm_opportunities ADD COLUMN IF NOT EXISTS discount_approval_applied_id UUID;
