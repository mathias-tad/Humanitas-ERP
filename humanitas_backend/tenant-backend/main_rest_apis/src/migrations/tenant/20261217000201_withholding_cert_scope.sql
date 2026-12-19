-- Company/branch scope for withholding_certificates (AGENTS.md rule 16).
DO $scope$
DECLARE
    spec text[];
    owned text[] := ARRAY['withholding_certificates'];
BEGIN
    FOREACH spec SLICE 1 IN ARRAY owned LOOP
        EXECUTE format($trg$
            CREATE OR REPLACE FUNCTION trg_set_company_branch_%1$s() RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN
                IF NEW.company_id IS NULL AND NEW.created_by IS NOT NULL THEN
                    SELECT u.company_id, u.branch_id INTO NEW.company_id, NEW.branch_id
                      FROM users u WHERE u.id = NEW.created_by;
                END IF;
                RETURN NEW;
            END $$;
            DROP TRIGGER IF EXISTS trg_set_company_branch ON %1$I;
            CREATE TRIGGER trg_set_company_branch BEFORE INSERT ON %1$I
                FOR EACH ROW EXECUTE FUNCTION trg_set_company_branch_%1$s();
        $trg$, spec[1]);
    END LOOP;
END $scope$;
