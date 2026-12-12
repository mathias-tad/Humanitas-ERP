-- ==============================================================================
-- Purchasing <-> Inventory bridge (featureslist §3 "Goods Receipt Notes"; Odoo purchase_stock):
-- the receipts of a purchase order. Confirming an order creates the receipt into its warehouse;
-- a receipt that is done writes qty_received back onto the order lines, and a backorder receipt
-- is created for what has not arrived. Scope (rule 16): a link takes its order's company and
-- branch, wired by 20261211000302_purchasing_scope.sql. Idempotent.
-- ==============================================================================
CREATE TABLE IF NOT EXISTS purchase_order_receipts (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    purchase_order_id  UUID        NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
    transfer_id        UUID        NOT NULL REFERENCES inventory_transfers(id) ON DELETE CASCADE,
    is_backorder       BOOLEAN     NOT NULL DEFAULT false,
    company_id         UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id          UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by         UUID,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_purchase_order_receipts_transfer ON purchase_order_receipts (transfer_id);
CREATE INDEX IF NOT EXISTS idx_purchase_order_receipts_order ON purchase_order_receipts (purchase_order_id);
