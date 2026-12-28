-- migrate:statement
ALTER TABLE property_applications
  ADD COLUMN IF NOT EXISTS commission_rate_bps INTEGER
    CHECK (commission_rate_bps IS NULL OR commission_rate_bps BETWEEN 0 AND 10000),
  ADD COLUMN IF NOT EXISTS commission_basis TEXT
    CHECK (commission_basis IS NULL OR commission_basis IN ('booking_total', 'room_subtotal'))

-- migrate:statement
CREATE TABLE IF NOT EXISTS partner_payouts (
  id UUID PRIMARY KEY,
  application_id UUID NOT NULL REFERENCES property_applications(id),
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL CHECK (currency IN ('USD', 'EUR', 'GBP')),
  payout_reference TEXT NOT NULL,
  paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
)

-- migrate:statement
CREATE INDEX IF NOT EXISTS partner_payouts_application_paid_idx
  ON partner_payouts(application_id, paid_at DESC)
