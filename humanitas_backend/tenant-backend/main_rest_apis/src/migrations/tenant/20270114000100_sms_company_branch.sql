-- ==============================================================================
-- SMS per company and per branch (featureslist §25): next to the default gateway (company_id and
-- branch_id NULL), a company may have its own gateway (company_id set, branch_id NULL) and a branch
-- its own (branch_id set, company_id = the branch's company). A text goes through its branch's,
-- else its company's, else the default. Each message records the gateway it used (settings_id),
-- so each gateway keeps its own daily limit. Nothing is removed. Idempotent.
-- ==============================================================================
ALTER TABLE sms_messages ADD COLUMN IF NOT EXISTS settings_id UUID;
CREATE INDEX IF NOT EXISTS idx_sms_messages_settings_day ON sms_messages (settings_id, created_at);
CREATE INDEX IF NOT EXISTS idx_sms_messages_branch_id ON sms_messages (branch_id);
CREATE INDEX IF NOT EXISTS idx_sms_settings_branch_id ON sms_settings (branch_id);

-- One gateway per level. The old one-row rule (one row with company_id NULL) would refuse a branch
-- of a company-less branch, so it is replaced by one default row with both NULL.
CREATE UNIQUE INDEX IF NOT EXISTS uq_sms_settings_default ON sms_settings ((true)) WHERE company_id IS NULL AND branch_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_sms_settings_company ON sms_settings (company_id) WHERE company_id IS NOT NULL AND branch_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_sms_settings_branch ON sms_settings (branch_id) WHERE branch_id IS NOT NULL;
DROP INDEX IF EXISTS uq_sms_settings_tenant;

