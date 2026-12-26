-- migrate:statement
CREATE TABLE IF NOT EXISTS accounts (
    id UUID PRIMARY KEY,
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    password_salt TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )

-- migrate:statement
CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL
  )

-- migrate:statement
CREATE INDEX IF NOT EXISTS sessions_account_id_idx ON sessions(account_id)

-- migrate:statement
CREATE TABLE IF NOT EXISTS favorites (
    account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    stay_slug TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (account_id, stay_slug)
  )

-- migrate:statement
CREATE TABLE IF NOT EXISTS saved_searches (
    id UUID PRIMARY KEY,
    account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    destination TEXT NOT NULL,
    check_in DATE NOT NULL,
    check_out DATE NOT NULL,
    guests INTEGER NOT NULL CHECK (guests > 0),
    rooms INTEGER NOT NULL CHECK (rooms > 0),
    property_type TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )

-- migrate:statement
CREATE INDEX IF NOT EXISTS saved_searches_account_created_idx
    ON saved_searches(account_id, created_at DESC)

-- migrate:statement
CREATE TABLE IF NOT EXISTS bookings (
    id UUID PRIMARY KEY,
    stay_slug TEXT NOT NULL,
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT NOT NULL,
    check_in DATE NOT NULL,
    check_out DATE NOT NULL,
    guests INTEGER NOT NULL CHECK (guests > 0),
    rooms INTEGER NOT NULL CHECK (rooms > 0),
    currency TEXT NOT NULL,
    payment_method TEXT NOT NULL,
    voucher TEXT,
    installments BOOLEAN NOT NULL DEFAULT FALSE,
    split_payment BOOLEAN NOT NULL DEFAULT FALSE,
    stay_name TEXT NOT NULL,
    stay_location TEXT NOT NULL,
    nights INTEGER NOT NULL CHECK (nights > 0),
    subtotal NUMERIC(12,2) NOT NULL,
    cleaning_fee NUMERIC(12,2) NOT NULL,
    taxes NUMERIC(12,2) NOT NULL,
    discount NUMERIC(12,2) NOT NULL,
    total NUMERIC(12,2) NOT NULL,
    status TEXT NOT NULL,
    payment_status TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    cancelled_at TIMESTAMPTZ,
    refund_amount NUMERIC(12,2)
  )

-- migrate:statement
ALTER TABLE bookings
    ADD COLUMN IF NOT EXISTS account_id UUID REFERENCES accounts(id)

-- migrate:statement
CREATE INDEX IF NOT EXISTS bookings_email_created_idx
    ON bookings(email, created_at DESC)

-- migrate:statement
CREATE TABLE IF NOT EXISTS reviews (
    id UUID PRIMARY KEY,
    stay_slug TEXT NOT NULL,
    booking_id UUID NOT NULL UNIQUE,
    account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    author_name TEXT NOT NULL,
    rating NUMERIC(2,1) NOT NULL CHECK (rating BETWEEN 1 AND 5),
    categories JSONB NOT NULL,
    text TEXT NOT NULL,
    status TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    moderated_at TIMESTAMPTZ
  )

-- migrate:statement
CREATE INDEX IF NOT EXISTS reviews_stay_status_idx
    ON reviews(stay_slug, status, created_at DESC)

-- migrate:statement
CREATE TABLE IF NOT EXISTS abuse_reports (
    id UUID PRIMARY KEY,
    review_id UUID NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
    account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    reason TEXT NOT NULL,
    details TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (review_id, account_id)
  )

-- migrate:statement
CREATE INDEX IF NOT EXISTS abuse_reports_review_idx
    ON abuse_reports(review_id, created_at DESC)

-- migrate:statement
CREATE TABLE IF NOT EXISTS identity_verifications (
    account_id UUID PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
    document_type TEXT NOT NULL,
    country_code TEXT NOT NULL,
    document_last_four TEXT NOT NULL,
    status TEXT NOT NULL,
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    reviewed_at TIMESTAMPTZ,
    reviewer_notes TEXT
  )

-- migrate:statement
CREATE INDEX IF NOT EXISTS identity_verifications_status_idx
    ON identity_verifications(status, submitted_at DESC)

-- migrate:statement
CREATE TABLE IF NOT EXISTS fraud_signals (
    id UUID PRIMARY KEY,
    booking_id UUID,
    account_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
    score INTEGER NOT NULL CHECK (score BETWEEN 0 AND 100),
    level TEXT NOT NULL,
    reasons JSONB NOT NULL,
    decision TEXT NOT NULL,
    status TEXT NOT NULL,
    ip_address TEXT,
    user_agent TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    reviewed_at TIMESTAMPTZ
  )

-- migrate:statement
CREATE INDEX IF NOT EXISTS fraud_signals_status_created_idx
    ON fraud_signals(status, created_at DESC)

-- migrate:statement
CREATE TABLE IF NOT EXISTS stay_inventory (
    stay_slug TEXT NOT NULL,
    inventory_date DATE NOT NULL,
    available_rooms INTEGER NOT NULL CHECK (available_rooms >= 0),
    base_price NUMERIC(12,2),
    PRIMARY KEY (stay_slug, inventory_date)
  )

-- migrate:statement
CREATE INDEX IF NOT EXISTS stay_inventory_date_idx
    ON stay_inventory(inventory_date, stay_slug)

-- migrate:statement
CREATE TABLE IF NOT EXISTS availability_holds (
    id UUID PRIMARY KEY,
    stay_slug TEXT NOT NULL,
    check_in DATE NOT NULL,
    check_out DATE NOT NULL,
    rooms INTEGER NOT NULL CHECK (rooms > 0),
    expires_at TIMESTAMPTZ NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )

-- migrate:statement
CREATE INDEX IF NOT EXISTS availability_holds_stay_dates_idx
    ON availability_holds(stay_slug, check_in, check_out, status)

-- migrate:statement
CREATE TABLE IF NOT EXISTS notification_preferences (
    account_id UUID PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
    email_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    sms_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    push_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    phone TEXT,
    push_subscription JSONB,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )

-- migrate:statement
CREATE TABLE IF NOT EXISTS notifications (
    id UUID PRIMARY KEY,
    account_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
    booking_id UUID,
    channel TEXT NOT NULL CHECK (channel IN ('email', 'sms', 'push')),
    event_type TEXT NOT NULL,
    recipient TEXT NOT NULL,
    subject TEXT,
    body TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'queued',
    provider TEXT,
    provider_message_id TEXT,
    error TEXT,
    attempts INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    sent_at TIMESTAMPTZ
  )

-- migrate:statement
CREATE INDEX IF NOT EXISTS notifications_account_created_idx
    ON notifications(account_id, created_at DESC)

-- migrate:statement
CREATE INDEX IF NOT EXISTS notifications_status_created_idx
    ON notifications(status, created_at ASC)

-- migrate:statement
CREATE TABLE IF NOT EXISTS support_tickets (
    id UUID PRIMARY KEY,
    account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    booking_id UUID REFERENCES bookings(id) ON DELETE SET NULL,
    category TEXT NOT NULL CHECK (
      category IN ('booking', 'payment', 'cancellation', 'refund', 'property', 'other')
    ),
    subject TEXT NOT NULL CHECK (char_length(subject) BETWEEN 5 AND 120),
    status TEXT NOT NULL DEFAULT 'open' CHECK (
      status IN ('open', 'in_progress', 'waiting_on_traveler', 'resolved', 'closed')
    ),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )

-- migrate:statement
CREATE INDEX IF NOT EXISTS support_tickets_account_updated_idx
    ON support_tickets(account_id, updated_at DESC)

-- migrate:statement
CREATE INDEX IF NOT EXISTS support_tickets_status_updated_idx
    ON support_tickets(status, updated_at DESC)

-- migrate:statement
CREATE TABLE IF NOT EXISTS support_messages (
    id UUID PRIMARY KEY,
    ticket_id UUID NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
    author_type TEXT NOT NULL CHECK (author_type IN ('traveler', 'staff')),
    author_account_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
    author_name TEXT NOT NULL,
    body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )

-- migrate:statement
CREATE INDEX IF NOT EXISTS support_messages_ticket_created_idx
    ON support_messages(ticket_id, created_at ASC)

-- migrate:statement
CREATE TABLE IF NOT EXISTS audit_events (
    id UUID PRIMARY KEY,
    actor_type TEXT NOT NULL CHECK (
      actor_type IN ('account', 'staff', 'system', 'anonymous')
    ),
    actor_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
    action TEXT NOT NULL CHECK (char_length(action) BETWEEN 1 AND 100),
    entity_type TEXT NOT NULL CHECK (char_length(entity_type) BETWEEN 1 AND 60),
    entity_id TEXT NOT NULL CHECK (char_length(entity_id) BETWEEN 1 AND 200),
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )

-- migrate:statement
CREATE INDEX IF NOT EXISTS audit_events_created_idx
    ON audit_events(created_at DESC)

-- migrate:statement
CREATE INDEX IF NOT EXISTS audit_events_entity_idx
    ON audit_events(entity_type, entity_id, created_at DESC)

-- migrate:statement
INSERT INTO stay_inventory (stay_slug, inventory_date, available_rooms)
    SELECT stays.stay_slug, dates.inventory_date,
      CASE
        WHEN EXTRACT(ISODOW FROM dates.inventory_date) IN (6, 7) THEN 2
        ELSE 3
      END
    FROM (
      SELECT unnest(ARRAY[
        'harbor-pine-hotel',
        'casa-do-sol',
        'the-seaside-villa',
        'forest-glass-cabin',
        'old-town-house',
        'riverside-guest-room'
      ]::text[]) AS stay_slug
    ) stays
    CROSS JOIN (
      SELECT generate_series(
        DATE '2026-01-01',
        DATE '2028-12-31',
        INTERVAL '1 day'
      )::date AS inventory_date
    ) dates
    ON CONFLICT (stay_slug, inventory_date) DO NOTHING
