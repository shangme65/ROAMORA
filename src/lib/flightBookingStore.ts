import "server-only";

import { createHash, createHmac, randomUUID } from "node:crypto";
import { getDatabase } from "./db";
import type { FlightLeg } from "../types/flights";

export type FlightBookingStatus = "pending" | "confirmed" | "failed" | "cancelled";
export type FlightPaymentStatus = "authorized" | "captured" | "cancelled" | "capture_failed";
export type FlightRefundStatus = "not_required" | "pending" | "refunded" | "failed";

export type FlightBooking = {
  id: string;
  paymentIntentId: string;
  providerOrderId?: string;
  bookingReference?: string;
  providerCancellationId?: string;
  email: string;
  airline: string;
  legs: FlightLeg[];
  total: number;
  currency: string;
  status: FlightBookingStatus;
  paymentStatus: FlightPaymentStatus;
  refundStatus: FlightRefundStatus;
  refundAmount?: number;
  createdAt: string;
};

type FlightBookingRow = {
  id: string;
  stripe_payment_intent_id: string;
  provider_order_id: string | null;
  booking_reference: string | null;
  provider_cancellation_id: string | null;
  email: string;
  airline: string;
  itinerary: { legs: FlightLeg[] };
  total: string | number;
  currency: string;
  status: FlightBookingStatus;
  payment_status: FlightPaymentStatus;
  refund_status: FlightRefundStatus;
  refund_amount: string | number | null;
  created_at: string;
};

const bookingColumns = `id, stripe_payment_intent_id, provider_order_id, booking_reference,
  provider_cancellation_id, email, airline, itinerary, total, currency,
  status, payment_status, refund_status, refund_amount,
  created_at::text AS created_at`;

function accessTokenSecret() {
  const secret = process.env.SESSION_SECRET?.trim();
  if (!secret) throw new Error("SESSION_SECRET is required to protect flight confirmations.");
  return secret;
}

export function createFlightBookingId() { return randomUUID(); }

export function createFlightBookingAccessToken(id: string) {
  return createHmac("sha256", accessTokenSecret()).update(`roamora-flight-booking:${id}`).digest("base64url");
}

function mapFlightBooking(row: FlightBookingRow): FlightBooking {
  return {
    id: row.id,
    paymentIntentId: row.stripe_payment_intent_id,
    providerOrderId: row.provider_order_id ?? undefined,
    bookingReference: row.booking_reference ?? undefined,
    providerCancellationId: row.provider_cancellation_id ?? undefined,
    email: row.email,
    airline: row.airline,
    legs: row.itinerary.legs,
    total: Number(row.total),
    currency: row.currency,
    status: row.status,
    paymentStatus: row.payment_status,
    refundStatus: row.refund_status,
    refundAmount: row.refund_amount === null ? undefined : Number(row.refund_amount),
    createdAt: row.created_at,
  };
}

export async function createPendingFlightBooking(input: {
  id: string;
  paymentIntentId: string;
  accessToken: string;
  email: string;
  airline: string;
  legs: FlightLeg[];
  total: number;
  currency: string;
}) {
  const sql = getDatabase();
  const rows = (await sql`
    INSERT INTO flight_bookings (
      id, stripe_payment_intent_id, email, airline, itinerary,
      total, currency, status, payment_status, access_token_hash
    ) VALUES (
      ${input.id}, ${input.paymentIntentId}, ${input.email}, ${input.airline},
      ${JSON.stringify({ legs: input.legs })}::jsonb, ${input.total},
      ${input.currency}, 'pending', 'authorized',
      ${createHash("sha256").update(input.accessToken).digest("hex")}
    )
    ON CONFLICT (stripe_payment_intent_id) DO NOTHING
    RETURNING id
  `) as { id: string }[];
  return rows[0]?.id;
}

export async function getFlightBookingByPaymentIntent(paymentIntentId: string) {
  const sql = getDatabase();
  const rows = (await sql`
    SELECT ${sql.unsafe(bookingColumns)}
    FROM flight_bookings
    WHERE stripe_payment_intent_id = ${paymentIntentId}
    LIMIT 1
  `) as FlightBookingRow[];
  return rows[0] ? mapFlightBooking(rows[0]) : undefined;
}

export async function getFlightBookingsByEmail(email: string) {
  const sql = getDatabase();
  const rows = (await sql`
    SELECT ${sql.unsafe(bookingColumns)}
    FROM flight_bookings
    WHERE lower(email) = ${email.trim().toLowerCase()}
      AND status IN ('confirmed', 'cancelled')
    ORDER BY created_at DESC
  `) as FlightBookingRow[];
  return rows.map(mapFlightBooking);
}

export async function updateFlightBookingProviderOrder(id: string, providerOrderId: string, bookingReference: string | undefined) {
  const sql = getDatabase();
  await sql`
    UPDATE flight_bookings
    SET provider_order_id = ${providerOrderId},
        booking_reference = ${bookingReference ?? null},
        status = 'confirmed',
        updated_at = NOW()
    WHERE id = ${id}
  `;
}

export async function updateFlightBookingPayment(id: string, paymentStatus: FlightPaymentStatus) {
  const sql = getDatabase();
  await sql`UPDATE flight_bookings SET payment_status = ${paymentStatus}, updated_at = NOW() WHERE id = ${id}`;
}

export async function updateFlightBookingPaymentByIntent(paymentIntentId: string, paymentStatus: FlightPaymentStatus) {
  const sql = getDatabase();
  await sql`UPDATE flight_bookings SET payment_status = ${paymentStatus}, updated_at = NOW() WHERE stripe_payment_intent_id = ${paymentIntentId}`;
}

export async function recordFlightCancellation(input: {
  id: string;
  providerCancellationId: string;
  refundAmount: number;
  refundStatus: FlightRefundStatus;
}) {
  const sql = getDatabase();
  const rows = (await sql`
    UPDATE flight_bookings
    SET status = 'cancelled',
        provider_cancellation_id = ${input.providerCancellationId},
        refund_amount = ${input.refundAmount},
        refund_status = ${input.refundStatus},
        updated_at = NOW()
    WHERE id = ${input.id} AND status = 'confirmed'
    RETURNING id
  `) as { id: string }[];
  return rows.length > 0;
}

export async function updateFlightRefundStatus(id: string, status: FlightRefundStatus) {
  const sql = getDatabase();
  await sql`UPDATE flight_bookings SET refund_status = ${status}, updated_at = NOW() WHERE id = ${id} AND status = 'cancelled'`;
}

export async function failFlightBooking(id: string) {
  const sql = getDatabase();
  await sql`UPDATE flight_bookings SET status = 'failed', payment_status = 'cancelled', updated_at = NOW() WHERE id = ${id}`;
}

export async function getFlightBooking(id: string, accessToken: string | null) {
  if (!accessToken) return undefined;
  const sql = getDatabase();
  const accessTokenHash = createHash("sha256").update(accessToken).digest("hex");
  const rows = (await sql`
    SELECT ${sql.unsafe(bookingColumns)}
    FROM flight_bookings
    WHERE id = ${id} AND access_token_hash = ${accessTokenHash}
    LIMIT 1
  `) as FlightBookingRow[];
  return rows[0] ? mapFlightBooking(rows[0]) : undefined;
}
