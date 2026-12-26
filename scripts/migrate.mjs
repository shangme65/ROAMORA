import { neon } from "@neondatabase/serverless";

const connectionString = process.env.DATABASE_URL?.trim();

if (!connectionString) {
  throw new Error(
    "DATABASE_URL is required. Add your Neon connection string before running migrations.",
  );
}

const sql = neon(connectionString);

const statements = [
  `CREATE TABLE IF NOT EXISTS accounts (
    id UUID PRIMARY KEY,
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    password_salt TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS sessions_account_id_idx ON sessions(account_id)`,
  `CREATE TABLE IF NOT EXISTS favorites (
    account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    stay_slug TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (account_id, stay_slug)
  )`,
  `CREATE TABLE IF NOT EXISTS saved_searches (
    id UUID PRIMARY KEY,
    account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    destination TEXT NOT NULL,
    check_in DATE NOT NULL,
    check_out DATE NOT NULL,
    guests INTEGER NOT NULL CHECK (guests > 0),
    rooms INTEGER NOT NULL CHECK (rooms > 0),
    property_type TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS saved_searches_account_created_idx
    ON saved_searches(account_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS bookings (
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
  )`,
  `ALTER TABLE bookings
    ADD COLUMN IF NOT EXISTS account_id UUID REFERENCES accounts(id)`,
  `CREATE INDEX IF NOT EXISTS bookings_email_created_idx
    ON bookings(email, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS reviews (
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
  )`,
  `CREATE INDEX IF NOT EXISTS reviews_stay_status_idx
    ON reviews(stay_slug, status, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS abuse_reports (
    id UUID PRIMARY KEY,
    review_id UUID NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
    account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    reason TEXT NOT NULL,
    details TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (review_id, account_id)
  )`,
  `CREATE INDEX IF NOT EXISTS abuse_reports_review_idx
    ON abuse_reports(review_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS identity_verifications (
    account_id UUID PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
    document_type TEXT NOT NULL,
    country_code TEXT NOT NULL,
    document_last_four TEXT NOT NULL,
    status TEXT NOT NULL,
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    reviewed_at TIMESTAMPTZ,
    reviewer_notes TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS identity_verifications_status_idx
    ON identity_verifications(status, submitted_at DESC)`,
  `CREATE TABLE IF NOT EXISTS fraud_signals (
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
  )`,
  `CREATE INDEX IF NOT EXISTS fraud_signals_status_created_idx
    ON fraud_signals(status, created_at DESC)`,
];

for (const [index, statement] of statements.entries()) {
  try {
    await sql.query(statement);
  } catch (error) {
    throw new Error(
      `Neon migration statement ${index + 1} failed: ${error.message}`,
      { cause: error },
    );
  }
}

console.log(`Neon schema ready (${statements.length} statements).`);
