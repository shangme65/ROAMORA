-- migrate:statement
CREATE TABLE IF NOT EXISTS travel_alerts (
  id UUID PRIMARY KEY,
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  stay_slug TEXT NOT NULL,
  check_in DATE NOT NULL,
  check_out DATE NOT NULL,
  rooms INTEGER NOT NULL CHECK (rooms BETWEEN 1 AND 10),
  watch_price BOOLEAN NOT NULL DEFAULT FALSE,
  watch_availability BOOLEAN NOT NULL DEFAULT FALSE,
  baseline_price NUMERIC(12,2) NOT NULL CHECK (baseline_price >= 0),
  last_seen_price NUMERIC(12,2) NOT NULL CHECK (last_seen_price >= 0),
  last_available BOOLEAN NOT NULL DEFAULT FALSE,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  next_check_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_checked_at TIMESTAMPTZ,
  locked_until TIMESTAMPTZ,
  lock_token UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (watch_price OR watch_availability),
  CHECK (check_out > check_in),
  UNIQUE (account_id, stay_slug, check_in, check_out, rooms)
)

-- migrate:statement
ALTER TABLE notifications
  DROP CONSTRAINT IF EXISTS notifications_channel_check

-- migrate:statement
ALTER TABLE notifications
  ADD CONSTRAINT notifications_channel_check
  CHECK (channel IN ('email', 'sms', 'push', 'in_app'))

-- migrate:statement
CREATE INDEX IF NOT EXISTS travel_alerts_due_idx
  ON travel_alerts(next_check_at, locked_until)
  WHERE enabled = TRUE

-- migrate:statement
CREATE INDEX IF NOT EXISTS travel_alerts_account_created_idx
  ON travel_alerts(account_id, created_at DESC)
