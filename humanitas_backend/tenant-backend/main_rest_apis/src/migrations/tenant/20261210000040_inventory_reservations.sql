-- ==============================================================================
-- Stock reservations (featureslist §4 "Automated real-time stock reservation upon SO confirmation
-- with warehouse allocation").
-- An open transfer that takes stock out of a warehouse holds the free stock it needs: one row per
-- (line, quant, quantity), added to inventory_quants.reserved_quantity, so free stock is
-- quantity − reserved_quantity. Rows go when the transfer is marked done (just before the stock
-- moves), cancelled or deleted, or when Check availability is run again.
-- Company/branch scope (rule 16): wired by 20261210000041_inventory_reservations_scope.sql.
-- Idempotent.
-- ==============================================================================
CREATE TABLE IF NOT EXISTS inventory_reservations (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    move_id     UUID          NOT NULL REFERENCES inventory_moves(id) ON DELETE CASCADE,
    quant_id    UUID          REFERENCES inventory_quants(id) ON DELETE SET NULL,
    quantity    NUMERIC(18,4) NOT NULL CHECK (quantity > 0),
    company_id  UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id   UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at  TIMESTAMPTZ   NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_inventory_reservations_move       ON inventory_reservations (move_id);
CREATE INDEX IF NOT EXISTS idx_inventory_reservations_quant      ON inventory_reservations (quant_id);
CREATE INDEX IF NOT EXISTS idx_inventory_reservations_company_id ON inventory_reservations (company_id);
CREATE INDEX IF NOT EXISTS idx_inventory_reservations_branch_id  ON inventory_reservations (branch_id);

-- Nothing wrote reserved_quantity before; start from a clean slate.
UPDATE inventory_quants SET reserved_quantity = 0
 WHERE reserved_quantity <> 0 AND NOT EXISTS (SELECT 1 FROM inventory_reservations);
