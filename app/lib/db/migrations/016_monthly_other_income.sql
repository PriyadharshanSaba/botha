-- Income that has no invoice (e.g. money paid in directly), entered by an
-- admin on the dashboard: one figure per IST month, added to that month's
-- invoiced income.
CREATE TABLE IF NOT EXISTS monthly_other_income (
  month        TEXT PRIMARY KEY,                 -- 'YYYY-MM' (IST)
  amount_paise BIGINT NOT NULL,
  note         TEXT,
  updated_at   TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_by   TEXT,

  CONSTRAINT monthly_other_income_month_check CHECK (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  CONSTRAINT monthly_other_income_amount_check CHECK (amount_paise >= 0)
);
