-- Voice and video calls in chat (featureslist §31): one row per call, for history and reports.
-- Media goes peer to peer (WebRTC) and is never stored; this keeps who called whom, when and how long.
CREATE TABLE IF NOT EXISTS call_sessions (
    id                UUID PRIMARY KEY,
    conversation_id   UUID         NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    started_by        UUID         NOT NULL,
    kind              VARCHAR(5)   NOT NULL CHECK (kind IN ('audio', 'video')),
    state             VARCHAR(8)   NOT NULL DEFAULT 'ringing' CHECK (state IN ('ringing', 'active', 'ended')),
    end_reason        VARCHAR(10)  CHECK (end_reason IN ('missed', 'declined', 'cancelled', 'completed')),
    participants      UUID[]       NOT NULL DEFAULT '{}',
    created_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
    answered_at       TIMESTAMPTZ,
    ended_at          TIMESTAMPTZ,
    duration_seconds  INTEGER      NOT NULL DEFAULT 0,
    -- Company and branch of the conversation (rule 16), filled by the trigger below.
    company_id        UUID,
    branch_id         UUID
);
CREATE INDEX IF NOT EXISTS idx_call_sessions_conversation ON call_sessions (conversation_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_call_sessions_participants ON call_sessions USING GIN (participants);
ALTER TABLE call_sessions ADD COLUMN IF NOT EXISTS company_id UUID;
ALTER TABLE call_sessions ADD COLUMN IF NOT EXISTS branch_id UUID;
CREATE INDEX IF NOT EXISTS idx_call_sessions_company_id ON call_sessions (company_id);
-- A call takes the company and branch of its conversation.
DROP TRIGGER IF EXISTS trg_inherit_scope_call_sessions ON call_sessions;
CREATE TRIGGER trg_inherit_scope_call_sessions BEFORE INSERT ON call_sessions FOR EACH ROW EXECUTE FUNCTION trg_inherit_company_branch('conversations', 'conversation_id');
