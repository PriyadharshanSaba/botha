-- 1) Paid / unpaid tracking on invoices uses the existing status column
--    ('issued' = unpaid, 'paid' = paid). Course (subscriber) invoices are
--    issued only after Razorpay captures payment, so they are paid by
--    definition: backfill them. CFO & services (manual) invoices are
--    post-paid and stay 'issued' until an admin ticks them paid.
UPDATE invoices
   SET status = 'paid'
 WHERE buyer_type = 'subscriber'
   AND status = 'issued';

-- 2) Monthly expenses entered by an admin on the dashboard (one figure per
--    IST month). Stand-in source until Zoho Books is wired in.
CREATE TABLE IF NOT EXISTS monthly_expenses (
  month        TEXT PRIMARY KEY,                 -- 'YYYY-MM' (IST)
  amount_paise BIGINT NOT NULL,
  note         TEXT,
  updated_at   TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_by   TEXT,

  CONSTRAINT monthly_expenses_month_check CHECK (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  CONSTRAINT monthly_expenses_amount_check CHECK (amount_paise >= 0)
);
