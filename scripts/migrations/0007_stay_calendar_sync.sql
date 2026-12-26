-- migrate:statement
CREATE TABLE IF NOT EXISTS stay_calendar_feeds (
  id UUID PRIMARY KEY,
  stay_slug TEXT NOT NULL CHECK (char_length(stay_slug) BETWEEN 1 AND 120),
  feed_name TEXT NOT NULL CHECK (char_length(btrim(feed_name)) BETWEEN 2 AND 100),
  feed_url TEXT NOT NULL CHECK (char_length(feed_url) BETWEEN 10 AND 2048),
  active_sync_batch_id UUID,
  last_synced_at TIMESTAMPTZ,
  last_sync_status TEXT NOT NULL DEFAULT 'never'
    CHECK (last_sync_status IN ('never', 'success', 'error')),
  last_sync_error TEXT CHECK (
    last_sync_error IS NULL OR char_length(last_sync_error) <= 300
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (stay_slug, feed_url)
)

-- migrate:statement
CREATE INDEX IF NOT EXISTS stay_calendar_feeds_stay_idx
  ON stay_calendar_feeds(stay_slug, created_at)

-- migrate:statement
CREATE TABLE IF NOT EXISTS stay_calendar_events (
  id UUID PRIMARY KEY,
  feed_id UUID NOT NULL REFERENCES stay_calendar_feeds(id) ON DELETE CASCADE,
  sync_batch_id UUID NOT NULL,
  event_uid TEXT NOT NULL CHECK (char_length(event_uid) BETWEEN 1 AND 500),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  CHECK (end_date > start_date),
  UNIQUE (feed_id, sync_batch_id, event_uid)
)

-- migrate:statement
CREATE INDEX IF NOT EXISTS stay_calendar_events_batch_dates_idx
  ON stay_calendar_events(feed_id, sync_batch_id, start_date, end_date)

-- migrate:statement
CREATE TABLE IF NOT EXISTS stay_calendar_exports (
  stay_slug TEXT PRIMARY KEY CHECK (char_length(stay_slug) BETWEEN 1 AND 120),
  token UUID NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  rotated_at TIMESTAMPTZ
)
