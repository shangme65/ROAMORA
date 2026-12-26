-- migrate:statement
CREATE TABLE IF NOT EXISTS flight_bookings (
  id UUID PRIMARY KEY,
  stripe_payment_intent_id TEXT NOT NULL UNIQUE,
  provider_order_id TEXT UNIQUE,
  booking_reference TEXT,
  email TEXT NOT NULL,
  airline TEXT NOT NULL,
  itinerary JSONB NOT NULL,
  total NUMERIC(12,2) NOT NULL CHECK (total > 0),
  currency TEXT NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  status TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'failed')),
  payment_status TEXT NOT NULL CHECK (
    payment_status IN ('authorized', 'captured', 'cancelled', 'capture_failed')
  ),
  access_token_hash TEXT NOT NULL CHECK (access_token_hash ~ '^[0-9a-f]{64}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
)

-- migrate:statement
CREATE INDEX IF NOT EXISTS flight_bookings_email_created_idx
  ON flight_bookings (lower(email), created_at DESC)
