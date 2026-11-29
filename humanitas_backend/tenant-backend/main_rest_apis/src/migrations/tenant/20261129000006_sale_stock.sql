-- ==============================================================================
-- Sales <-> Inventory bridge (featureslist §28, module map rule 30; Odoo's sale_stock).
--
-- Sales and Inventory are independent modules: neither knows the other. This bridge, active when a
-- tenant has both, creates the delivery when an order is confirmed, writes the delivered
-- quantities back onto the order lines when a delivery is done (and a backorder for what is left),
-- and cancels the open deliveries of a cancelled order. Its one table links an order to its
-- delivery transfers. Scope (rule 16): a link takes its order's company and branch, wired by
-- 20261129000008_sales_scope.sql. Idempotent.
-- ==============================================================================
CREATE TABLE IF NOT EXISTS sale_order_deliveries (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sale_order_id  UUID        NOT NULL REFERENCES sales_orders(id) ON DELETE CASCADE,
    transfer_id    UUID        NOT NULL REFERENCES inventory_transfers(id) ON DELETE CASCADE,
    -- A delivery created for what an earlier one left behind.
    is_backorder   BOOLEAN     NOT NULL DEFAULT false,
    company_id     UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id      UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by     UUID,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_sale_order_deliveries_transfer ON sale_order_deliveries (transfer_id);
CREATE INDEX IF NOT EXISTS idx_sale_order_deliveries_order ON sale_order_deliveries (sale_order_id);
