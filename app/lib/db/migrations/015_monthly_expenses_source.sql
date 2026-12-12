-- Track where each month's expense figure came from: typed in by an admin
-- ('manual') or pulled from Zoho Books by the dashboard's sync button
-- ('zoho'). Existing rows were all entered by hand.

ALTER TABLE monthly_expenses
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'manual';

ALTER TABLE monthly_expenses
  DROP CONSTRAINT IF EXISTS monthly_expenses_source_check;

ALTER TABLE monthly_expenses
  ADD CONSTRAINT monthly_expenses_source_check CHECK (source IN ('manual', 'zoho'));
