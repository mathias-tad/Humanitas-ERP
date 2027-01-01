-- ==============================================================================
-- POS fast user switching: numerical PIN and barcode badge code (featureslist line 616).
--
-- A cashier types a 4-6 digit PIN on a number pad or scans a badge barcode to
-- take over the terminal without closing the session. The PIN is stored as a
-- bcrypt hash; the badge code is a unique random token printed on the badge.
--
-- Also adds a payment_method_account column on pos_payment_method so each method
-- can map to its own journal account (cash, bank, mobile money, customer credit),
-- which the future POS-Accounting bridge and reports need.
-- Idempotent.
-- ==============================================================================

-- POS PIN hash on users (bcrypt, nullable — not every user uses POS).
ALTER TABLE users ADD COLUMN IF NOT EXISTS pos_pin_hash VARCHAR(100);

-- POS badge code: a short unique token for barcode/NFC badge scanning.
ALTER TABLE users ADD COLUMN IF NOT EXISTS pos_badge_code VARCHAR(50);
CREATE UNIQUE INDEX IF NOT EXISTS uq_users_pos_badge_code ON users (pos_badge_code) WHERE pos_badge_code IS NOT NULL;

-- Payment method account key (for accounting bridge mapping, e.g. 'cash', 'bank', 'mobile_money', 'customer_credit').
ALTER TABLE pos_payment_method ADD COLUMN IF NOT EXISTS account_key VARCHAR(30);

-- Wrong PINs lock that cashier's PIN for a while (5 tries, then 15 minutes), so a PIN cannot be guessed.
ALTER TABLE users ADD COLUMN IF NOT EXISTS pos_pin_failed_count INT NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS pos_pin_locked_until TIMESTAMPTZ;
