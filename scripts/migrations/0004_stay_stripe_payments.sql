-- migrate:statement
ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS stripe_payment_intent_id TEXT

-- migrate:statement
CREATE UNIQUE INDEX IF NOT EXISTS bookings_stripe_payment_intent_uidx
  ON bookings (stripe_payment_intent_id)

-- migrate:statement
CREATE TABLE IF NOT EXISTS stay_payment_drafts (
  id UUID PRIMARY KEY,
  request_id UUID NOT NULL UNIQUE,
  request_hash TEXT NOT NULL CHECK (request_hash ~ '^[0-9a-f]{64}$'),
  payment_intent_id TEXT,
  booking_input JSONB,
  amount_minor INTEGER NOT NULL CHECK (amount_minor >= 50),
  currency TEXT NOT NULL CHECK (currency IN ('USD', 'EUR', 'GBP')),
  review_required BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL CHECK (
    status IN ('pending', 'confirmed', 'cancelled', 'refunded', 'blocked')
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
)

-- migrate:statement
CREATE UNIQUE INDEX IF NOT EXISTS stay_payment_drafts_intent_uidx
  ON stay_payment_drafts (payment_intent_id)
  WHERE payment_intent_id IS NOT NULL

-- migrate:statement
CREATE INDEX IF NOT EXISTS stay_payment_drafts_pending_idx
  ON stay_payment_drafts (created_at)
  WHERE status = 'pending'
