-- ==============================================================================
-- Every MoR transaction type on sales documents (EIMS_REFERENCE.md §2 transaction_type): B2C, B2B,
-- B2G, G2C, G2B, G2G and EXP, the same in Sales, Invoicing and (later) POS and the online store.
-- EXP, G2B and G2C are zero-rated by the calculation service; B2B, B2G, G2B and EXP need the buyer's
-- TIN (MoR 7008); G2x is for government sellers (eims_settings.seller_is_government). Idempotent.
-- ==============================================================================
DO $$
DECLARE
    t text;
    c record;
BEGIN
    FOREACH t IN ARRAY ARRAY['invoices', 'sales_orders'] LOOP
        IF to_regclass(t) IS NULL THEN CONTINUE; END IF;
        -- Drop the old column check (B2C/B2B/B2G only), whatever PostgreSQL named it.
        FOR c IN
            SELECT con.conname FROM pg_constraint con
             WHERE con.conrelid = t::regclass AND con.contype = 'c'
               AND pg_get_constraintdef(con.oid) ILIKE '%transaction_type%'
               AND con.conname <> 'chk_' || t || '_transaction_type'
        LOOP
            EXECUTE format('ALTER TABLE %I DROP CONSTRAINT %I', t, c.conname);
        END LOOP;
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_' || t || '_transaction_type') THEN
            EXECUTE format(
                'ALTER TABLE %I ADD CONSTRAINT %I CHECK (transaction_type IN (''B2C'', ''B2B'', ''B2G'', ''G2C'', ''G2B'', ''G2G'', ''EXP''))',
                t, 'chk_' || t || '_transaction_type');
        END IF;
    END LOOP;
END $$;

INSERT INTO eims_codes (list_name, code, name, rate, sort_order) VALUES
    ('transaction_type', 'EXP', 'Export', NULL, 7)
ON CONFLICT (list_name, code) DO NOTHING;
