-- ==============================================================================
-- Company/branch scope for pos_payment_transaction (child of pos_order).
-- Runs after 20270117000300_pos_payment_gateway.sql.
-- Idempotent.
-- ==============================================================================
DO $$
DECLARE
    t text := 'pos_payment_transaction';
    parent text := 'pos_order';
    fk text := 'order_id';
BEGIN
    IF to_regclass(format('public.%I', t)) IS NULL OR to_regclass(format('public.%I', parent)) IS NULL THEN RETURN; END IF;

    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (company_id)', 'idx_' || t || '_company_id', t);
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (branch_id)',  'idx_' || t || '_branch_id', t);

    EXECUTE format(
        'UPDATE %I c SET company_id = COALESCE(c.company_id::text, p.company_id::text)::uuid, branch_id = COALESCE(c.branch_id::text, p.branch_id::text)::uuid
           FROM %I p WHERE p.id::text = c.%I::text AND (c.company_id IS NULL OR c.branch_id IS NULL)', t, parent, fk);

    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_inherit_scope_' || t) THEN
        EXECUTE format('CREATE TRIGGER %I BEFORE INSERT ON %I FOR EACH ROW EXECUTE FUNCTION trg_inherit_company_branch(%L, %L)',
            'trg_inherit_scope_' || t, t, parent, fk);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_cascade_scope_' || t) THEN
        EXECUTE format('CREATE TRIGGER %I AFTER UPDATE OF company_id, branch_id ON %I FOR EACH ROW EXECUTE FUNCTION trg_cascade_company_branch(%L, %L)',
            'trg_cascade_scope_' || t, parent, t, fk);
    END IF;
END $$;
