-- ==============================================================================
-- VoIP v2 Stages 7 & 8: Provider cost, usage metering & AI post-call insights
-- Idempotent migration (20270104000600).
-- ==============================================================================

ALTER TABLE voip_calls ADD COLUMN IF NOT EXISTS provider_cost numeric(10,4) NOT NULL DEFAULT 0;
ALTER TABLE voip_calls ADD COLUMN IF NOT EXISTS ai_transcript text;
ALTER TABLE voip_calls ADD COLUMN IF NOT EXISTS ai_summary text;
ALTER TABLE voip_calls ADD COLUMN IF NOT EXISTS ai_sentiment varchar(24);
ALTER TABLE voip_calls ADD COLUMN IF NOT EXISTS ai_action_items jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE voip_calls ADD COLUMN IF NOT EXISTS ai_minutes numeric(8,2) NOT NULL DEFAULT 0;
