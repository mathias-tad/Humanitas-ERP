-- CRM round 5: customer relationship tracking, activity reminders with email tracking,
-- service-request subtype on complaints, and customer feedback collection.

-- ── 1. Related companies ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS crm_related_companies (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id  UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  related_contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  relationship VARCHAR(50) NOT NULL DEFAULT 'related',
  notes       TEXT,
  company_id  UUID,
  branch_id   UUID,
  created_by  UUID,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(contact_id, related_contact_id),
  CHECK (contact_id <> related_contact_id)
);
CREATE INDEX IF NOT EXISTS idx_crm_related_companies_contact
  ON crm_related_companies (contact_id);
CREATE INDEX IF NOT EXISTS idx_crm_related_companies_related
  ON crm_related_companies (related_contact_id);

-- ── 2. Activity reminders and email tracking ────────────────────────────────────
ALTER TABLE crm_activities ADD COLUMN IF NOT EXISTS reminder_minutes INT;
ALTER TABLE crm_activities ADD COLUMN IF NOT EXISTS reminder_sent BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE crm_activities ADD COLUMN IF NOT EXISTS email_message_id VARCHAR(500);
ALTER TABLE crm_activities ADD COLUMN IF NOT EXISTS email_from VARCHAR(255);
ALTER TABLE crm_activities ADD COLUMN IF NOT EXISTS email_to TEXT[];
ALTER TABLE crm_activities ADD COLUMN IF NOT EXISTS email_subject VARCHAR(500);

CREATE INDEX IF NOT EXISTS idx_crm_activities_pending_reminder
  ON crm_activities (due_at)
  WHERE reminder_minutes IS NOT NULL AND NOT reminder_sent AND done_at IS NULL;

-- ── 3. Complaint type: complaint vs service_request ─────────────────────────────
ALTER TABLE crm_complaints ADD COLUMN IF NOT EXISTS request_type VARCHAR(20) NOT NULL DEFAULT 'complaint';
CREATE INDEX IF NOT EXISTS idx_crm_complaints_request_type
  ON crm_complaints (request_type, status) WHERE is_active;

-- ── 4. Customer feedback ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS crm_feedback (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id      UUID REFERENCES contacts(id),
  complaint_id    UUID REFERENCES crm_complaints(id),
  feedback_type   VARCHAR(30) NOT NULL DEFAULT 'general',
  score           INT CHECK (score BETWEEN 0 AND 10),  -- NPS: 0-6 detractors, 7-8 passives, 9-10 promoters
  comment         TEXT,
  submitted_by_name  VARCHAR(255),
  submitted_by_email VARCHAR(255),
  company_id      UUID,
  branch_id       UUID,
  is_active       BOOLEAN NOT NULL DEFAULT true,
  created_by      UUID,
  updated_by      UUID,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_crm_feedback_contact
  ON crm_feedback (contact_id) WHERE is_active;
CREATE INDEX IF NOT EXISTS idx_crm_feedback_complaint
  ON crm_feedback (complaint_id) WHERE is_active;
CREATE INDEX IF NOT EXISTS idx_crm_feedback_type
  ON crm_feedback (feedback_type, created_at DESC) WHERE is_active;
