-- migrate:statement
ALTER TABLE property_applications
  ADD COLUMN IF NOT EXISTS stay_slug TEXT

-- migrate:statement
CREATE UNIQUE INDEX IF NOT EXISTS property_applications_stay_slug_idx
  ON property_applications(stay_slug)
  WHERE stay_slug IS NOT NULL
