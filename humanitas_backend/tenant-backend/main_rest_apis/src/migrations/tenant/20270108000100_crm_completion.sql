-- CRM completion (featureslist §4.1 items 1.1–1.10): duplicate checking, routing rules,
-- qualification SLA, web-to-lead forms, teams & territories, targets, complaints, dashboard KPIs.
-- Migration range 20270108000100–20270108000999 is reserved for the CRM engineer.

-- ── Lead duplicate checking (1.1) ──────────────────────────────────────────────
-- Normalised phone: strip non-digits, keep last 9 for Ethiopian numbers.
CREATE OR REPLACE FUNCTION crm_normalise_phone(raw TEXT) RETURNS TEXT LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN
  IF raw IS NULL OR raw = '' THEN RETURN NULL; END IF;
  RETURN right(regexp_replace(raw, '\D', '', 'g'), 9);
END;
$$;

ALTER TABLE crm_leads ADD COLUMN IF NOT EXISTS phone_normalised VARCHAR(20);
ALTER TABLE crm_leads ADD COLUMN IF NOT EXISTS mobile_normalised VARCHAR(20);
CREATE INDEX IF NOT EXISTS idx_crm_leads_phone_norm ON crm_leads (phone_normalised) WHERE phone_normalised IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_crm_leads_mobile_norm ON crm_leads (mobile_normalised) WHERE mobile_normalised IS NOT NULL;

-- Back-fill existing leads.
UPDATE crm_leads SET phone_normalised = crm_normalise_phone(phone) WHERE phone IS NOT NULL AND phone_normalised IS NULL;
UPDATE crm_leads SET mobile_normalised = crm_normalise_phone(mobile) WHERE mobile IS NOT NULL AND mobile_normalised IS NULL;

-- Trigger keeps normalised columns in sync.
CREATE OR REPLACE FUNCTION trg_crm_lead_normalise_phone() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.phone_normalised := crm_normalise_phone(NEW.phone);
  NEW.mobile_normalised := crm_normalise_phone(NEW.mobile);
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS crm_lead_normalise_phone ON crm_leads;
CREATE TRIGGER crm_lead_normalise_phone BEFORE INSERT OR UPDATE OF phone, mobile ON crm_leads
  FOR EACH ROW EXECUTE FUNCTION trg_crm_lead_normalise_phone();

-- ── Lead routing rules (1.1) ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS crm_routing_rules (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name          VARCHAR(255) NOT NULL,
    -- round_robin | territory | workload
    strategy      VARCHAR(20)  NOT NULL DEFAULT 'round_robin'
                  CHECK (strategy IN ('round_robin', 'territory', 'workload')),
    -- Which leads this rule matches (NULL = all).
    match_sources UUID[]       DEFAULT '{}',   -- lead source ids
    match_cities  TEXT[]       DEFAULT '{}',   -- city name patterns (case-insensitive)
    match_tags    TEXT[]       DEFAULT '{}',   -- tag patterns
    -- The pool of users to assign to.
    assignee_ids  UUID[]       NOT NULL DEFAULT '{}',
    -- Round-robin: last index assigned (wraps around).
    rr_index      INTEGER      NOT NULL DEFAULT 0,
    priority      INTEGER      NOT NULL DEFAULT 0,
    is_active     BOOLEAN      NOT NULL DEFAULT true,
    company_id    UUID,
    branch_id     UUID,
    created_by    UUID,
    updated_by    UUID,
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_crm_routing_rules_active ON crm_routing_rules (priority DESC) WHERE is_active;

-- ── Qualification SLA (1.1) ────────────────────────────────────────────────────
ALTER TABLE crm_leads ADD COLUMN IF NOT EXISTS sla_qualified_by TIMESTAMPTZ;
ALTER TABLE crm_leads ADD COLUMN IF NOT EXISTS sla_contacted_by TIMESTAMPTZ;
ALTER TABLE crm_leads ADD COLUMN IF NOT EXISTS sla_breached BOOLEAN NOT NULL DEFAULT false;

-- ── Web-to-lead forms (1.1) ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS crm_web_forms (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name          VARCHAR(255) NOT NULL,
    slug          VARCHAR(100) NOT NULL,
    -- Which fields to show on the form.
    fields        JSONB        NOT NULL DEFAULT '[]',
    -- Campaign source tag attached to leads created from this form.
    campaign_tag  VARCHAR(100),
    source_id     UUID REFERENCES crm_lead_sources(id),
    owner_id      UUID,                        -- default owner
    -- CAPTCHA: 'none' | 'turnstile'
    captcha       VARCHAR(20)  NOT NULL DEFAULT 'none',
    redirect_url  VARCHAR(2000),
    thank_you     TEXT,
    is_active     BOOLEAN      NOT NULL DEFAULT true,
    company_id    UUID,
    branch_id     UUID,
    created_by    UUID,
    updated_by    UUID,
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_crm_web_forms_slug ON crm_web_forms (lower(slug));

-- Submissions (audit trail; the lead is created from this).
CREATE TABLE IF NOT EXISTS crm_web_form_submissions (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    form_id       UUID         NOT NULL REFERENCES crm_web_forms(id),
    lead_id       UUID REFERENCES crm_leads(id),
    data          JSONB        NOT NULL DEFAULT '{}',
    ip_address    VARCHAR(45),
    user_agent    TEXT,
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_crm_web_form_submissions_form ON crm_web_form_submissions (form_id, created_at DESC);
ALTER TABLE crm_web_form_submissions ADD COLUMN IF NOT EXISTS company_id UUID REFERENCES companies(id) ON DELETE SET NULL;
ALTER TABLE crm_web_form_submissions ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES branches(id) ON DELETE SET NULL;

-- ── CRM Teams and Territories (1.6) ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS crm_teams (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name         VARCHAR(255) NOT NULL,
    leader_id    UUID,          -- team leader (a user)
    company_id   UUID,
    branch_id    UUID,
    is_active    BOOLEAN      NOT NULL DEFAULT true,
    created_by   UUID,
    updated_by   UUID,
    created_at   TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_crm_teams_name
    ON crm_teams (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name)) WHERE is_active;

CREATE TABLE IF NOT EXISTS crm_team_members (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    team_id    UUID NOT NULL REFERENCES crm_teams(id) ON DELETE CASCADE,
    user_id    UUID NOT NULL,
    role       VARCHAR(20) NOT NULL DEFAULT 'member' CHECK (role IN ('leader', 'member')),
    company_id UUID,
    branch_id  UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_crm_team_members ON crm_team_members (team_id, user_id);

CREATE TABLE IF NOT EXISTS crm_territories (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name         VARCHAR(255) NOT NULL,
    -- Matching criteria.
    regions      TEXT[]       NOT NULL DEFAULT '{}',
    industries   TEXT[]       NOT NULL DEFAULT '{}',
    company_size VARCHAR(30)  CHECK (company_size IS NULL OR company_size IN ('small', 'medium', 'large', 'enterprise')),
    -- Who owns this territory.
    team_id      UUID REFERENCES crm_teams(id),
    owner_id     UUID,          -- individual owner
    company_id   UUID,
    branch_id    UUID,
    is_active    BOOLEAN      NOT NULL DEFAULT true,
    created_by   UUID,
    updated_by   UUID,
    created_at   TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_crm_territories_name
    ON crm_territories (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name)) WHERE is_active;

-- ── Targets and quotas (1.6) ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS crm_targets (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    -- monthly | quarterly
    period_type      VARCHAR(10)  NOT NULL DEFAULT 'monthly' CHECK (period_type IN ('monthly', 'quarterly')),
    period_start     DATE         NOT NULL,
    period_end       DATE         NOT NULL,
    -- Target for a user, a team or both.
    user_id          UUID,
    team_id          UUID REFERENCES crm_teams(id),
    target_revenue   NUMERIC(18,2) NOT NULL DEFAULT 0,
    target_deals     INTEGER      NOT NULL DEFAULT 0,
    target_leads     INTEGER      NOT NULL DEFAULT 0,
    -- Actuals (updated by a periodic job or on deal close).
    actual_revenue   NUMERIC(18,2) NOT NULL DEFAULT 0,
    actual_deals     INTEGER      NOT NULL DEFAULT 0,
    actual_leads     INTEGER      NOT NULL DEFAULT 0,
    weighted_pipeline NUMERIC(18,2) NOT NULL DEFAULT 0,
    company_id       UUID,
    branch_id        UUID,
    created_by       UUID,
    updated_by       UUID,
    created_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT chk_crm_targets_has_owner CHECK (user_id IS NOT NULL OR team_id IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_crm_targets_user_period
    ON crm_targets (user_id, period_start) WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_crm_targets_team_period
    ON crm_targets (team_id, period_start) WHERE team_id IS NOT NULL AND user_id IS NULL;

-- Commission rates per team member (simple %).
CREATE TABLE IF NOT EXISTS crm_commission_rates (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id          UUID NOT NULL,
    rate_percent     NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (rate_percent >= 0 AND rate_percent <= 100),
    effective_from   DATE NOT NULL DEFAULT CURRENT_DATE,
    effective_to     DATE,
    company_id       UUID,
    branch_id        UUID,
    created_by       UUID,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── Deal revenue split (1.2) ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS crm_deal_splits (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    opportunity_id   UUID NOT NULL REFERENCES crm_opportunities(id) ON DELETE CASCADE,
    user_id          UUID NOT NULL,
    split_percent    NUMERIC(5,2) NOT NULL DEFAULT 100 CHECK (split_percent > 0 AND split_percent <= 100),
    company_id       UUID,
    branch_id        UUID,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_crm_deal_splits ON crm_deal_splits (opportunity_id, user_id);

-- Link leads and opportunities to teams.
ALTER TABLE crm_leads ADD COLUMN IF NOT EXISTS team_id UUID;
ALTER TABLE crm_opportunities ADD COLUMN IF NOT EXISTS team_id UUID;
CREATE INDEX IF NOT EXISTS idx_crm_leads_team ON crm_leads (team_id) WHERE team_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_crm_opportunities_team ON crm_opportunities (team_id) WHERE team_id IS NOT NULL;

-- ── Competitors (1.2 won/loss analysis) ────────────────────────────────────────
ALTER TABLE crm_opportunities ADD COLUMN IF NOT EXISTS competitor VARCHAR(255);

-- ── Customer custom fields (1.3) ───────────────────────────────────────────────
-- Custom fields stored in contacts.custom_fields (JSONB), no new table needed.
-- But we need an industry field on contacts for the 360° view.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'contacts' AND column_name = 'industry') THEN
    ALTER TABLE contacts ADD COLUMN industry VARCHAR(100);
  END IF;
END $$;

-- ── Complaints / service requests (1.8) ────────────────────────────────────────
CREATE SEQUENCE IF NOT EXISTS crm_complaint_code_seq START 1;

CREATE TABLE IF NOT EXISTS crm_complaints (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code             VARCHAR(30) NOT NULL DEFAULT ('SR' || lpad(nextval('crm_complaint_code_seq')::text, 6, '0')),
    subject          VARCHAR(500) NOT NULL,
    description      TEXT,
    -- open | in_progress | resolved | closed | reopened
    status           VARCHAR(20) NOT NULL DEFAULT 'open'
                     CHECK (status IN ('open', 'in_progress', 'resolved', 'closed', 'reopened')),
    -- low | medium | high | urgent
    priority         VARCHAR(10) NOT NULL DEFAULT 'medium'
                     CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
    due_date         DATE,
    contact_id       UUID REFERENCES contacts(id),
    -- reporter: could be a user or an external person (portal).
    reported_by_user UUID,
    reported_by_name VARCHAR(255),
    reported_by_email VARCHAR(255),
    reported_by_phone VARCHAR(30),
    -- assigned to a person or team.
    assigned_to      UUID,
    team_id          UUID REFERENCES crm_teams(id),
    -- Resolution.
    resolution_notes TEXT,
    resolved_at      TIMESTAMPTZ,
    resolved_by      UUID,
    closed_at        TIMESTAMPTZ,
    -- Satisfaction.
    satisfaction_rating INTEGER CHECK (satisfaction_rating IS NULL OR satisfaction_rating BETWEEN 1 AND 5),
    satisfaction_comment TEXT,
    rated_at         TIMESTAMPTZ,
    -- Related records.
    related_type     VARCHAR(20) CHECK (related_type IS NULL OR related_type IN ('opportunity', 'order', 'invoice')),
    related_id       UUID,
    tags             TEXT[] NOT NULL DEFAULT '{}',
    company_id       UUID,
    branch_id        UUID,
    is_active        BOOLEAN NOT NULL DEFAULT true,
    created_by       UUID,
    updated_by       UUID,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_crm_complaints_code ON crm_complaints (lower(code));
CREATE INDEX IF NOT EXISTS idx_crm_complaints_status ON crm_complaints (status) WHERE is_active;
CREATE INDEX IF NOT EXISTS idx_crm_complaints_contact ON crm_complaints (contact_id) WHERE contact_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_crm_complaints_assigned ON crm_complaints (assigned_to) WHERE assigned_to IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_crm_complaints_company ON crm_complaints (company_id);

-- ── Stage history (1.2 — time in each stage, already tracked via timeline but need a denormalised table for reports) ──
CREATE TABLE IF NOT EXISTS crm_stage_history (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    opportunity_id  UUID NOT NULL REFERENCES crm_opportunities(id) ON DELETE CASCADE,
    stage_id        UUID NOT NULL REFERENCES crm_stages(id),
    entered_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    exited_at       TIMESTAMPTZ,
    duration_hours  NUMERIC(10,2),
    company_id      UUID,
    branch_id       UUID
);
CREATE INDEX IF NOT EXISTS idx_crm_stage_history_opp ON crm_stage_history (opportunity_id, entered_at);

-- ── CRM settings per company (SLA defaults, routing) ──────────────────────────
CREATE TABLE IF NOT EXISTS crm_settings (
    id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id               UUID,
    branch_id                UUID,
    -- SLA timers (hours).
    sla_contact_hours        INTEGER DEFAULT 24,    -- contact within N hours
    sla_qualify_hours        INTEGER DEFAULT 72,    -- qualify within N hours
    sla_escalation_user_id   UUID,                  -- escalate to this user
    -- Auto-assignment.
    auto_assign_enabled      BOOLEAN NOT NULL DEFAULT false,
    default_routing_rule_id  UUID REFERENCES crm_routing_rules(id),
    -- Lead scoring weights (simple).
    score_budget_weight      INTEGER NOT NULL DEFAULT 25,
    score_timeline_weight    INTEGER NOT NULL DEFAULT 25,
    score_authority_weight   INTEGER NOT NULL DEFAULT 25,
    score_need_weight        INTEGER NOT NULL DEFAULT 25,
    created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at               TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_crm_settings_company
    ON crm_settings (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- ── Automation rules (1.5 — simple trigger→condition→action) ──────────────────
CREATE TABLE IF NOT EXISTS crm_automations (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name         VARCHAR(255) NOT NULL,
    -- trigger: lead_created | lead_status_changed | deal_created | deal_stage_changed | deal_won | deal_lost | activity_overdue
    trigger_event VARCHAR(40) NOT NULL,
    -- conditions: JSON array of {field, operator, value}
    conditions   JSONB NOT NULL DEFAULT '[]',
    -- actions: JSON array of {type, params} — assign_owner, send_notification, create_activity, update_field, send_email
    actions      JSONB NOT NULL DEFAULT '[]',
    is_active    BOOLEAN NOT NULL DEFAULT true,
    company_id   UUID,
    branch_id    UUID,
    created_by   UUID,
    updated_by   UUID,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── Lead scoring (computed, stored for quick access) ──────────────────────────
ALTER TABLE crm_leads ADD COLUMN IF NOT EXISTS lead_score INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_crm_leads_score ON crm_leads (lead_score DESC) WHERE is_active AND status IN ('new', 'contacted', 'qualified');
