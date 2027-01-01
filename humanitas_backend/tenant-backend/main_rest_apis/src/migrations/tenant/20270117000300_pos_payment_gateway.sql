-- ==============================================================================
-- POS payment gateway configuration and transaction tracking.
--
-- Adds gateway configuration to payment methods (Telebirr H5/QR, card terminal)
-- and a transaction table for tracking payment lifecycle (initiated → confirmed / failed).
--
-- Also adds hardware peripheral config to pos_config for ESC/POS printers,
-- cash drawers, and customer-facing displays.
--
-- Idempotent.
-- ==============================================================================

-- Gateway configuration on payment methods (encrypted JSONB for credentials).
-- For Telebirr: { app_id, short_code, public_key_ref } (secrets in env, not DB)
-- For card terminal: { terminal_ip, terminal_port, terminal_type }
ALTER TABLE pos_payment_method ADD COLUMN IF NOT EXISTS gateway_config JSONB;

-- Payment gateway transactions track the lifecycle of each gateway-initiated payment.
CREATE TABLE IF NOT EXISTS pos_payment_transaction (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id            UUID         REFERENCES pos_order(id) ON DELETE CASCADE,  -- empty until the order is saved
    payment_method_id   UUID         REFERENCES pos_payment_method(id) ON DELETE SET NULL,
    -- Our reference (sent to gateway).
    out_trade_no        VARCHAR(64)  NOT NULL,
    -- Gateway-returned reference (e.g. Telebirr transaction id).
    gateway_ref         VARCHAR(128),
    -- Amount in the smallest currency unit (cents/santim) for gateway, decimal for display.
    amount              NUMERIC(20,2) NOT NULL CHECK (amount > 0),
    currency            VARCHAR(3)   NOT NULL DEFAULT 'ETB',
    -- Lifecycle: initiated → pending → confirmed / failed / expired / cancelled.
    status              VARCHAR(20)  NOT NULL DEFAULT 'initiated'
                        CHECK (status IN ('initiated', 'pending', 'confirmed', 'failed', 'expired', 'cancelled')),
    -- Gateway-specific: the URL or data for the QR code the customer scans.
    qr_data             TEXT,
    -- Gateway-specific: the URL the customer is redirected to (for H5 flow).
    checkout_url        TEXT,
    -- Gateway-specific: raw response from the gateway.
    gateway_response    JSONB,
    -- Error information when status = 'failed'.
    error_message       TEXT,
    -- Timestamps.
    initiated_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
    confirmed_at        TIMESTAMPTZ,
    expires_at          TIMESTAMPTZ,
    company_id          UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id           UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_pos_payment_txn_order ON pos_payment_transaction (order_id);
CREATE INDEX IF NOT EXISTS idx_pos_payment_txn_status ON pos_payment_transaction (status) WHERE status IN ('initiated', 'pending');
CREATE UNIQUE INDEX IF NOT EXISTS uq_pos_payment_txn_trade_no ON pos_payment_transaction (out_trade_no);

-- Hardware peripheral config on POS terminals.
-- receipt_printer: { type: 'escpos', connection: 'network'|'usb'|'bluetooth', ip?, port?, vid?, pid? }
-- cash_drawer: { enabled: true, printer_kick: true, pulse_pin: 0|1 }
-- customer_display: { type: 'line_display'|'screen', connection: 'network'|'usb', ip?, port? }
ALTER TABLE pos_config ADD COLUMN IF NOT EXISTS receipt_printer JSONB;
ALTER TABLE pos_config ADD COLUMN IF NOT EXISTS cash_drawer JSONB;
ALTER TABLE pos_config ADD COLUMN IF NOT EXISTS customer_display JSONB;
-- Paper size for receipt formatting (already exists as receipt_paper_size on some deployments, add if missing).
ALTER TABLE pos_config ADD COLUMN IF NOT EXISTS receipt_paper_size VARCHAR(10) NOT NULL DEFAULT '80mm';

-- A payment can be taken before the order is saved, and a payment method can be removed later.
ALTER TABLE pos_payment_transaction ALTER COLUMN order_id DROP NOT NULL;
ALTER TABLE pos_payment_transaction ALTER COLUMN payment_method_id DROP NOT NULL;
