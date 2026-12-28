-- migrate:statement
ALTER TABLE flight_bookings
  DROP CONSTRAINT IF EXISTS flight_bookings_status_check

-- migrate:statement
ALTER TABLE flight_bookings
  ADD CONSTRAINT flight_bookings_status_check
  CHECK (status IN ('pending', 'confirmed', 'failed', 'cancelled'))

-- migrate:statement
ALTER TABLE flight_bookings
  ADD COLUMN IF NOT EXISTS provider_cancellation_id TEXT

-- migrate:statement
ALTER TABLE flight_bookings
  ADD COLUMN IF NOT EXISTS refund_amount NUMERIC(12,2)

-- migrate:statement
ALTER TABLE flight_bookings
  ADD COLUMN IF NOT EXISTS refund_status TEXT NOT NULL DEFAULT 'not_required'

-- migrate:statement
ALTER TABLE flight_bookings
  ADD CONSTRAINT flight_bookings_refund_status_check
  CHECK (refund_status IN ('not_required', 'pending', 'refunded', 'failed'))
