-- Product toggle "Available in Point of Sale": the POS terminal lists only products that can be sold
-- and are turned on for it. Existing products stay available, so nothing disappears from a till.
ALTER TABLE products ADD COLUMN IF NOT EXISTS available_in_pos BOOLEAN NOT NULL DEFAULT true;
