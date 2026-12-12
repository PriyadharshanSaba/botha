-- One row per expense, so the dashboard can show what makes up a month's
-- total. Replaces the single figure per month in monthly_expenses, which is
-- no longer read (left in place; its totals were itemised into this table).
CREATE TABLE IF NOT EXISTS expense_items (
  id           TEXT PRIMARY KEY,
  expense_date DATE NOT NULL,
  description  TEXT NOT NULL,
  amount_paise BIGINT NOT NULL,
  source       TEXT NOT NULL DEFAULT 'manual',   -- 'manual' | 'zoho'
  created_at   TIMESTAMP NOT NULL DEFAULT NOW(),
  created_by   TEXT,

  CONSTRAINT expense_items_amount_check CHECK (amount_paise > 0),
  CONSTRAINT expense_items_source_check CHECK (source IN ('manual', 'zoho'))
);

CREATE INDEX IF NOT EXISTS idx_expense_items_date ON expense_items (expense_date);
