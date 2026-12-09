-- Manual invoices: bill an external client with no app user account
-- (e.g. one-off professional-fee invoices), through the same numbering /
-- tax / render / PDF pipeline as subscriber invoices.
-- See: app/lib/billing/issue.ts issueManualInvoice()

ALTER TABLE invoices ALTER COLUMN user_id DROP NOT NULL;

ALTER TABLE invoices
  ADD COLUMN IF NOT EXISTS buyer_type TEXT NOT NULL DEFAULT 'subscriber';

ALTER TABLE invoices
  ADD CONSTRAINT invoices_buyer_type_check
  CHECK (buyer_type IN ('subscriber', 'manual'));

-- A subscriber-path invoice must keep its user_id; only manual invoices may
-- omit it.
ALTER TABLE invoices
  ADD CONSTRAINT invoices_user_id_required_for_subscriber
  CHECK (buyer_type = 'manual' OR user_id IS NOT NULL);
