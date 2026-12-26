import "server-only";

import { getDatabase } from "./db";

export type LoyaltyActivity = {
  bookingId: string;
  bookingType: "stay" | "flight";
  description: string;
  createdAt: string;
  points: number;
};

export type LoyaltySummary = {
  balance: number;
  activity: LoyaltyActivity[];
};

type LoyaltyActivityRow = {
  booking_id: string;
  booking_type: LoyaltyActivity["bookingType"];
  description: string;
  created_at: string;
  points: number;
  balance: string | number;
};

export async function getLoyaltySummary(accountId: string) {
  const sql = getDatabase();
  const rows = (await sql`
    WITH eligible_bookings AS (
      SELECT
        bookings.id::text AS booking_id,
        'stay'::text AS booking_type,
        bookings.stay_name AS description,
        bookings.created_at,
        100::integer AS points
      FROM bookings
      JOIN accounts
        ON accounts.id = ${accountId}
      WHERE (
        bookings.account_id = accounts.id
        OR lower(bookings.email) = lower(accounts.email)
      )
        AND bookings.created_at >= accounts.loyalty_enrolled_at
        AND bookings.status = 'confirmed'
        AND bookings.payment_status = 'paid'

      UNION ALL

      SELECT
        flight_bookings.id::text AS booking_id,
        'flight'::text AS booking_type,
        flight_bookings.airline AS description,
        flight_bookings.created_at,
        100::integer AS points
      FROM flight_bookings
      JOIN accounts
        ON accounts.id = ${accountId}
      WHERE lower(flight_bookings.email) = lower(accounts.email)
        AND flight_bookings.created_at >= accounts.loyalty_enrolled_at
        AND flight_bookings.status = 'confirmed'
        AND flight_bookings.payment_status = 'captured'
    )
    SELECT
      booking_id,
      booking_type,
      description,
      created_at::text AS created_at,
      points,
      SUM(points) OVER () AS balance
    FROM eligible_bookings
    ORDER BY created_at DESC, booking_id DESC
    LIMIT 50
  `) as LoyaltyActivityRow[];

  return {
    balance: rows[0] ? Number(rows[0].balance) : 0,
    activity: rows.map((row) => ({
      bookingId: row.booking_id,
      bookingType: row.booking_type,
      description: row.description,
      createdAt: row.created_at,
      points: row.points,
    })),
  } satisfies LoyaltySummary;
}
