-- ==============================================================================
-- Internal transfers and petty cash (featureslist §5 Treasury; Odoo Accounting -> Internal
-- transfers, expenses paid in cash). A transfer moves money between two bank, cash or mobile money
-- accounts (a deposit of cash, a petty cash top-up, a withdrawal); a petty cash expense pays a
-- cost from a cash account, with its receipt and the input VAT on it. Each one posts a journal
-- entry (MISC for transfers, CSH for expenses) and is cancelled by reversing it, never edited.
-- Every table carries company_id and branch_id (rule 16; triggers in 20261227000201). Idempotent.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS account_cash_moves (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kind               VARCHAR(10)   NOT NULL CHECK (kind IN ('transfer', 'expense')),
    -- The posted entry's number (MISC/2026/0001, CSH/2026/0001).
    name               VARCHAR(64),
    state              VARCHAR(10)   NOT NULL DEFAULT 'posted' CHECK (state IN ('posted', 'cancelled')),
    move_date          DATE          NOT NULL DEFAULT CURRENT_DATE,
    -- Money leaves this bank, cash or mobile money account.
    from_account_id    UUID          NOT NULL REFERENCES account_accounts(id),
    -- A transfer: the bank, cash or mobile money account it goes to. An expense: the expense account.
    to_account_id      UUID          NOT NULL REFERENCES account_accounts(id),
    -- What leaves the from account (an expense: including its VAT).
    amount             NUMERIC(20,2) NOT NULL CHECK (amount > 0),
    -- Input VAT on a petty cash expense, claimed back (part of amount).
    tax_amount         NUMERIC(20,2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
    -- Who was paid (an expense) or who carried the money (a transfer).
    payee              VARCHAR(200),
    partner_id         UUID REFERENCES contacts(id) ON DELETE SET NULL,
    -- Receipt, slip or cheque number.
    reference          VARCHAR(100),
    memo               VARCHAR(500),
    entry_id           UUID REFERENCES journal_entries(id),
    reversal_entry_id  UUID REFERENCES journal_entries(id),
    cancelled_at       TIMESTAMPTZ,
    cancel_reason      VARCHAR(500),
    company_id         UUID REFERENCES companies(id) ON DELETE SET NULL,
    branch_id          UUID REFERENCES branches(id) ON DELETE SET NULL,
    created_by         UUID,
    created_at         TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT chk_account_cash_moves_accounts CHECK (from_account_id <> to_account_id),
    CONSTRAINT chk_account_cash_moves_tax CHECK (tax_amount < amount),
    CONSTRAINT chk_account_cash_moves_transfer_tax CHECK (kind = 'expense' OR tax_amount = 0)
);
CREATE INDEX IF NOT EXISTS idx_account_cash_moves_date ON account_cash_moves (move_date DESC);
CREATE INDEX IF NOT EXISTS idx_account_cash_moves_from ON account_cash_moves (from_account_id);
CREATE INDEX IF NOT EXISTS idx_account_cash_moves_to ON account_cash_moves (to_account_id);
