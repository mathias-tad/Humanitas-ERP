-- Scope trigger for barcode_audit_log: inherits company_id/branch_id from the parent product.
DO $scope$
DECLARE
    child  text := 'barcode_audit_log';
    parent text := 'products';
    fk     text := 'product_id';
BEGIN
    IF to_regclass(child) IS NULL THEN RETURN; END IF;
    EXECUTE format($f$
        CREATE OR REPLACE FUNCTION trg_inherit_%1$s_scope() RETURNS trigger AS $t$
        BEGIN
            IF NEW.%3$s IS NOT NULL THEN
                SELECT company_id, branch_id INTO NEW.company_id, NEW.branch_id
                  FROM %2$s WHERE id = NEW.%3$s;
            END IF;
            RETURN NEW;
        END $t$ LANGUAGE plpgsql;
        DROP TRIGGER IF EXISTS trg_%1$s_inherit_scope ON %1$s;
        CREATE TRIGGER trg_%1$s_inherit_scope BEFORE INSERT OR UPDATE OF %3$s ON %1$s
            FOR EACH ROW EXECUTE FUNCTION trg_inherit_%1$s_scope();
    $f$, child, parent, fk);
END $scope$;
