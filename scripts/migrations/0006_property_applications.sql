-- migrate:statement
CREATE TABLE IF NOT EXISTS property_applications (
  id UUID PRIMARY KEY,
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  property_name TEXT NOT NULL CHECK (char_length(btrim(property_name)) BETWEEN 2 AND 120),
  property_type TEXT NOT NULL CHECK (
    property_type IN ('Hotel', 'Apartment', 'Villa', 'House', 'Cabin', 'Room')
  ),
  location TEXT NOT NULL CHECK (char_length(btrim(location)) BETWEEN 3 AND 200),
  room_count INTEGER NOT NULL CHECK (room_count BETWEEN 1 AND 1000),
  website_url TEXT,
  description TEXT NOT NULL CHECK (char_length(btrim(description)) BETWEEN 30 AND 2000),
  contact_phone TEXT NOT NULL CHECK (char_length(btrim(contact_phone)) BETWEEN 7 AND 40),
  ownership_confirmed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'approved', 'rejected')
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at TIMESTAMPTZ,
  reviewer_notes TEXT CHECK (reviewer_notes IS NULL OR char_length(reviewer_notes) <= 1000),
  CHECK (
    (status = 'pending' AND reviewed_at IS NULL)
    OR (status IN ('approved', 'rejected') AND reviewed_at IS NOT NULL)
  )
)

-- migrate:statement
CREATE INDEX IF NOT EXISTS property_applications_account_created_idx
  ON property_applications(account_id, created_at DESC)

-- migrate:statement
CREATE INDEX IF NOT EXISTS property_applications_pending_created_idx
  ON property_applications(created_at ASC)
  WHERE status = 'pending'

-- migrate:statement
CREATE UNIQUE INDEX IF NOT EXISTS property_applications_pending_name_idx
  ON property_applications(account_id, lower(property_name))
  WHERE status = 'pending'
