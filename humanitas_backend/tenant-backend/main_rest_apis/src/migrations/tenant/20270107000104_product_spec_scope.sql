-- Scope triggers for product_spec_definitions (inherits from category) and product_spec_values (inherits from product).

-- product_spec_definitions inherits company_id/branch_id from its category.
DO $scope$
DECLARE
    child  text := 'product_spec_definitions';
    parent text := 'product_categories';
    fk     text := 'category_id';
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

-- product_spec_values inherits company_id/branch_id from its product.
DO $scope$
DECLARE
    child  text := 'product_spec_values';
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
