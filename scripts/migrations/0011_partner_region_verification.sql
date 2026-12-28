-- migrate:statement
ALTER TABLE property_applications
  ADD COLUMN IF NOT EXISTS country_code TEXT NOT NULL DEFAULT 'PT'
    CHECK (country_code ~ '^[A-Z]{2}$')
