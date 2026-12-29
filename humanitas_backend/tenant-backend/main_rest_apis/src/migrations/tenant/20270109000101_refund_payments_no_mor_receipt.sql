-- ==============================================================================
-- Migration: 20270109000101_refund_payments_no_mor_receipt.sql
-- A refund paid on a credit note (money going back to the customer) was marked to be sent to MoR
-- as a sales receipt (a collection), the same as a payment on an invoice. It now gets no MoR
-- receipt: the registered credit note is the correction. Refunds not sent yet (no RRN, not in the
-- WORM outbox) become not_required; those MoR already has keep their record. Idempotent.
-- ==============================================================================

UPDATE invoice_payments p
   SET eims_status = 'not_required', eims_error_code = NULL, eims_error_message = NULL
  FROM invoices i
 WHERE i.id = p.invoice_id AND i.document_type = 'CRE'
   AND p.rrn IS NULL AND p.eims_status IN ('ready', 'refused', 'pending')
   AND NOT EXISTS (SELECT 1 FROM eims_outbox x WHERE x.payment_id = p.id);
