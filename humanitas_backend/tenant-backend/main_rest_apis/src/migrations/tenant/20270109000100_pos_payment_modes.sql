-- ==============================================================================
-- Migration: 20270109000100_pos_payment_modes.sql
-- The POS -> Invoicing bridge stored card, bank-transfer and "other" payments as 'CARD',
-- 'Bank Transfer' and 'OTHER', which are not Invoicing payment modes, so MoR received them as
-- CASH. The bridge now stores 'Card', 'Local Bank Transfer' and 'CASH'. This corrects payments
-- that have not gone to MoR yet (no RRN and not waiting in the WORM outbox, whose payload never
-- changes). Payments MoR already has keep their record. Idempotent; no row is deleted.
-- ==============================================================================

UPDATE invoice_payments p
   SET payment_mode = CASE p.payment_mode WHEN 'CARD' THEN 'Card' WHEN 'Bank Transfer' THEN 'Local Bank Transfer' ELSE 'CASH' END
 WHERE p.payment_mode IN ('CARD', 'Bank Transfer', 'OTHER')
   AND p.rrn IS NULL
   AND NOT EXISTS (SELECT 1 FROM eims_outbox x WHERE x.payment_id = p.id);
