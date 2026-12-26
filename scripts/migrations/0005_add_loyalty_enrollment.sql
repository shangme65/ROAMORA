-- migrate:statement
ALTER TABLE accounts
  ADD COLUMN IF NOT EXISTS loyalty_enrolled_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
