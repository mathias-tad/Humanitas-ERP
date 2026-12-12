-- ==============================================================================
-- Manual MoR sending (accreditation): 'ready' and 'refused' eims_status values
-- on invoices and invoice_payments, plus auto_send_pos on eims_settings.
-- Idempotent.
-- ==============================================================================
DO $$
DECLARE
    c_name text;
BEGIN
    -- 1. invoices.eims_status CHECK constraint
    FOR c_name IN
        SELECT con.conname
          FROM pg_constraint con
          JOIN pg_class rel ON rel.oid = con.conrelid
         WHERE rel.relname = 'invoices'
           AND con.contype = 'c'
           AND pg_get_constraintdef(con.oid) LIKE '%eims_status%'
    LOOP
        EXECUTE format('ALTER TABLE invoices DROP CONSTRAINT IF EXISTS %I', c_name);
    END LOOP;

    IF to_regclass('public.invoices') IS NOT NULL THEN
        ALTER TABLE invoices
            ADD CONSTRAINT invoices_eims_status_check
            CHECK (eims_status IN ('not_required', 'ready', 'pending', 'queued', 'registered', 'refused', 'failed', 'cancelled'));
    END IF;

    -- 2. invoice_payments.eims_status CHECK constraint
    FOR c_name IN
        SELECT con.conname
          FROM pg_constraint con
          JOIN pg_class rel ON rel.oid = con.conrelid
         WHERE rel.relname = 'invoice_payments'
           AND con.contype = 'c'
           AND pg_get_constraintdef(con.oid) LIKE '%eims_status%'
    LOOP
        EXECUTE format('ALTER TABLE invoice_payments DROP CONSTRAINT IF EXISTS %I', c_name);
    END LOOP;

    IF to_regclass('public.invoice_payments') IS NOT NULL THEN
        ALTER TABLE invoice_payments
            ADD CONSTRAINT invoice_payments_eims_status_check
            CHECK (eims_status IN ('not_required', 'ready', 'pending', 'queued', 'registered', 'refused', 'failed'));
    END IF;

    -- 3. auto_send_pos on eims_settings (only POS receipts/invoices may send automatically)
    IF to_regclass('public.eims_settings') IS NOT NULL THEN
        ALTER TABLE eims_settings
            ADD COLUMN IF NOT EXISTS auto_send_pos BOOLEAN NOT NULL DEFAULT false;
    END IF;
END $$;
