-- ==============================================================================
-- Migration: 20270102000200_mrp_settings_unique_company.sql
-- One Manufacturing settings row per company (and one shared row with no company).
-- The settings save used ON CONFLICT on this expression with no index behind it, so every
-- save failed ("there is no unique or exclusion constraint matching the ON CONFLICT
-- specification"). The save now updates or inserts without needing the index; the index
-- stops MO numbering from adding a second row for a company.
-- Non-destructive: a database that already has duplicate rows keeps them and gets a notice
-- instead of the index (tenant migrations never delete data). Idempotent.
-- ==============================================================================

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM mrp_settings
         GROUP BY COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid)
        HAVING count(*) > 1
    ) THEN
        RAISE NOTICE 'mrp_settings has several rows for one company: unique index uq_mrp_settings_company not created';
    ELSE
        CREATE UNIQUE INDEX IF NOT EXISTS uq_mrp_settings_company
            ON mrp_settings ((COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid)));
    END IF;
END $$;
