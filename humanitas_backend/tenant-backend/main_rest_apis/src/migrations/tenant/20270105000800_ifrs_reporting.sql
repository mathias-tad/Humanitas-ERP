-- Stage 11: IFRS reporting framework — per-company reporting standard, statement lines and mappings
-- Idempotent — safe to run twice.

-- Company-level reporting framework choice (IFRS or local GAAP)
CREATE TABLE IF NOT EXISTS account_reporting_frameworks (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id      UUID NOT NULL,
  framework       VARCHAR(20) NOT NULL DEFAULT 'IFRS'
                  CHECK (framework IN ('IFRS','LOCAL_GAAP','US_GAAP')),
  effective_from  DATE NOT NULL DEFAULT CURRENT_DATE,
  notes           TEXT,
  created_by      UUID,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  branch_id       UUID,
  UNIQUE (company_id, framework)
);

-- IFRS / IAS statement line definitions (e.g. "Non-current assets", "Revenue", "Finance costs")
CREATE TABLE IF NOT EXISTS account_statement_lines (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  statement   VARCHAR(30) NOT NULL
              CHECK (statement IN ('balance_sheet','income_statement','cash_flow','equity_changes','notes')),
  code        VARCHAR(20) NOT NULL,
  name        VARCHAR(200) NOT NULL,
  parent_id   UUID REFERENCES account_statement_lines(id),
  section     VARCHAR(60),
  sequence    SMALLINT NOT NULL DEFAULT 0,
  is_total    BOOLEAN NOT NULL DEFAULT FALSE,
  sign        SMALLINT NOT NULL DEFAULT 1 CHECK (sign IN (-1, 1)),
  company_id  UUID,
  branch_id   UUID,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Map chart-of-accounts accounts → IFRS statement lines
CREATE TABLE IF NOT EXISTS account_statement_mappings (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id        UUID NOT NULL,
  statement_line_id UUID NOT NULL REFERENCES account_statement_lines(id) ON DELETE CASCADE,
  weight            NUMERIC(5,4) NOT NULL DEFAULT 1.0000,
  company_id        UUID,
  branch_id         UUID,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (account_id, statement_line_id)
);

-- IFRS disclosure notes (per statement, per period)
CREATE TABLE IF NOT EXISTS account_ifrs_notes (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  statement       VARCHAR(30) NOT NULL,
  statement_line_id UUID REFERENCES account_statement_lines(id),
  period_from     DATE NOT NULL,
  period_to       DATE NOT NULL,
  title           VARCHAR(300) NOT NULL,
  body            TEXT,
  sequence        SMALLINT NOT NULL DEFAULT 0,
  company_id      UUID,
  branch_id       UUID,
  created_by      UUID,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

DO $idx$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_class WHERE relname = 'idx_statement_lines_statement') THEN
    CREATE INDEX idx_statement_lines_statement ON account_statement_lines(statement);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_class WHERE relname = 'idx_statement_mappings_account') THEN
    CREATE INDEX idx_statement_mappings_account ON account_statement_mappings(account_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_class WHERE relname = 'idx_statement_mappings_line') THEN
    CREATE INDEX idx_statement_mappings_line ON account_statement_mappings(statement_line_id);
  END IF;
END $idx$;
