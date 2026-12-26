import "server-only";

import { randomUUID } from "node:crypto";
import { getDatabase } from "./db";

export type BookingStatus = "confirmed" | "cancelled";

export type BookingInput = {
  accountId?: string;
  holdId?: string;
  staySlug: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  rooms: number;
  currency: "USD" | "EUR" | "GBP";
  paymentMethod: "card" | "wallet";
  voucher?: string;
  installments: boolean;
  splitPayment: boolean;
};

export type Booking = BookingInput & {
  id: string;
  paymentIntentId?: string;
  stayName: string;
  stayLocation: string;
  nights: number;
  subtotal: number;
  cleaningFee: number;
  taxes: number;
  discount: number;
  total: number;
  status: BookingStatus;
  paymentStatus:
    | "paid"
    | "refunded"
    | "partially-refunded"
    | "demo-approved"
    | "manual-review"
    | "blocked";
  createdAt: string;
  cancelledAt?: string;
  refundAmount?: number;
};

type DbBookingRow = {
  id: string;
  stripe_payment_intent_id?: string | null;
  account_id: string | null;
  stay_slug: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  check_in: string;
  check_out: string;
  guests: number;
  rooms: number;
  currency: Booking["currency"];
  payment_method: Booking["paymentMethod"];
  voucher: string | null;
  installments: boolean;
  split_payment: boolean;
  stay_name: string;
  stay_location: string;
  nights: number;
  subtotal: string | number;
  cleaning_fee: string | number;
  taxes: string | number;
  discount: string | number;
  total: string | number;
  status: BookingStatus;
  payment_status: Booking["paymentStatus"];
  created_at: string;
  cancelled_at: string | null;
  refund_amount: string | number | null;
};

function mapBooking(row: DbBookingRow): Booking {
  return {
    id: row.id,
    paymentIntentId: row.stripe_payment_intent_id ?? undefined,
    accountId: row.account_id ?? undefined,
    staySlug: row.stay_slug,
    firstName: row.first_name,
    lastName: row.last_name,
    email: row.email,
    phone: row.phone,
    checkIn: row.check_in,
    checkOut: row.check_out,
    guests: row.guests,
    rooms: row.rooms,
    currency: row.currency,
    paymentMethod: row.payment_method,
    voucher: row.voucher ?? undefined,
    installments: row.installments,
    splitPayment: row.split_payment,
    stayName: row.stay_name,
    stayLocation: row.stay_location,
    nights: row.nights,
    subtotal: Number(row.subtotal),
    cleaningFee: Number(row.cleaning_fee),
    taxes: Number(row.taxes),
    discount: Number(row.discount),
    total: Number(row.total),
    status: row.status,
    paymentStatus: row.payment_status,
    createdAt: row.created_at,
    cancelledAt: row.cancelled_at ?? undefined,
    refundAmount:
      row.refund_amount === null ? undefined : Number(row.refund_amount),
  };
}

export async function getBooking(id: string) {
  const sql = getDatabase();
  const rows = (await sql`
    SELECT
      id, stripe_payment_intent_id, account_id, stay_slug,
      first_name, last_name, email, phone,
      check_in::text AS check_in, check_out::text AS check_out,
      guests, rooms, currency, payment_method, voucher,
      installments, split_payment, stay_name, stay_location, nights,
      subtotal, cleaning_fee, taxes, discount, total, status,
      payment_status, created_at::text AS created_at,
      cancelled_at::text AS cancelled_at, refund_amount
    FROM bookings
    WHERE id = ${id}
    LIMIT 1
  `) as DbBookingRow[];
  return rows[0] ? mapBooking(rows[0]) : undefined;
}

export async function getBookingsByEmail(email: string) {
  const sql = getDatabase();
  const normalizedEmail = email.trim().toLowerCase();
  const rows = (await sql`
    SELECT
      id, stripe_payment_intent_id, account_id, stay_slug,
      first_name, last_name, email, phone,
      check_in::text AS check_in, check_out::text AS check_out,
      guests, rooms, currency, payment_method, voucher,
      installments, split_payment, stay_name, stay_location, nights,
      subtotal, cleaning_fee, taxes, discount, total, status,
      payment_status, created_at::text AS created_at,
      cancelled_at::text AS cancelled_at, refund_amount
    FROM bookings
    WHERE lower(email) = ${normalizedEmail}
    ORDER BY created_at DESC
  `) as DbBookingRow[];
  return rows.map(mapBooking);
}

export async function getBookingByPaymentIntent(paymentIntentId: string) {
  const sql = getDatabase();
  const rows = (await sql`
    SELECT
      id, stripe_payment_intent_id, account_id, stay_slug,
      first_name, last_name, email, phone,
      check_in::text AS check_in, check_out::text AS check_out,
      guests, rooms, currency, payment_method, voucher,
      installments, split_payment, stay_name, stay_location, nights,
      subtotal, cleaning_fee, taxes, discount, total, status,
      payment_status, created_at::text AS created_at,
      cancelled_at::text AS cancelled_at, refund_amount
    FROM bookings
    WHERE stripe_payment_intent_id = ${paymentIntentId}
    LIMIT 1
  `) as DbBookingRow[];
  return rows[0] ? mapBooking(rows[0]) : undefined;
}

export async function getRecentBookingCountByEmail(
  email: string,
  minutes = 10,
) {
  const sql = getDatabase();
  const rows = (await sql`
    SELECT COUNT(*)::int AS count
    FROM bookings
    WHERE lower(email) = ${email.trim().toLowerCase()}
      AND created_at >= NOW() - (${minutes} * INTERVAL '1 minute')
  `) as { count: number }[];
  return rows[0]?.count ?? 0;
}

export async function createBooking(booking: Booking) {
  const sql = getDatabase();
  const auditEventId = randomUUID();
  const rows = (await sql`
    WITH created_booking AS (
      INSERT INTO bookings (
        id, stripe_payment_intent_id, account_id, stay_slug,
        first_name, last_name, email, phone,
        check_in, check_out, guests, rooms, currency, payment_method,
        voucher, installments, split_payment, stay_name, stay_location,
        nights, subtotal, cleaning_fee, taxes, discount, total,
        status, payment_status, created_at
      ) VALUES (
        ${booking.id}, ${booking.paymentIntentId ?? null},
        ${booking.accountId ?? null}, ${booking.staySlug},
        ${booking.firstName},
        ${booking.lastName}, ${booking.email}, ${booking.phone},
        ${booking.checkIn}, ${booking.checkOut}, ${booking.guests},
        ${booking.rooms}, ${booking.currency}, ${booking.paymentMethod},
        ${booking.voucher ?? null}, ${booking.installments},
        ${booking.splitPayment}, ${booking.stayName}, ${booking.stayLocation},
        ${booking.nights}, ${booking.subtotal}, ${booking.cleaningFee},
        ${booking.taxes}, ${booking.discount}, ${booking.total},
        ${booking.status}, ${booking.paymentStatus}, ${booking.createdAt}
      )
      ON CONFLICT DO NOTHING
      RETURNING
        id, stripe_payment_intent_id, account_id, stay_slug,
        first_name, last_name, email, phone,
        check_in, check_out, guests, rooms, currency, payment_method, voucher,
        installments, split_payment, stay_name, stay_location, nights,
        subtotal, cleaning_fee, taxes, discount, total, status,
        payment_status, created_at, cancelled_at, refund_amount
    ), audit_event AS (
      INSERT INTO audit_events (
        id, actor_type, actor_id, action, entity_type, entity_id, metadata
      )
      SELECT
        ${auditEventId},
        CASE WHEN account_id IS NULL THEN 'anonymous' ELSE 'account' END,
        account_id, 'booking.created', 'booking', id::text,
        jsonb_build_object(
          'status', status,
          'paymentStatus', payment_status,
          'total', total,
          'currency', currency
        )
      FROM created_booking
      RETURNING id
    )
    SELECT
      created_booking.id, created_booking.stripe_payment_intent_id,
      created_booking.account_id,
      created_booking.stay_slug, created_booking.first_name,
      created_booking.last_name, created_booking.email, created_booking.phone,
      created_booking.check_in::text AS check_in,
      created_booking.check_out::text AS check_out,
      created_booking.guests, created_booking.rooms, created_booking.currency,
      created_booking.payment_method, created_booking.voucher,
      created_booking.installments, created_booking.split_payment,
      created_booking.stay_name, created_booking.stay_location,
      created_booking.nights, created_booking.subtotal,
      created_booking.cleaning_fee, created_booking.taxes,
      created_booking.discount, created_booking.total, created_booking.status,
      created_booking.payment_status,
      created_booking.created_at::text AS created_at,
      created_booking.cancelled_at::text AS cancelled_at,
      created_booking.refund_amount
    FROM created_booking
    JOIN audit_event ON TRUE
  `) as DbBookingRow[];
  if (rows[0]) return { booking: mapBooking(rows[0]), created: true };

  const existing = booking.paymentIntentId
    ? await getBookingByPaymentIntent(booking.paymentIntentId)
    : undefined;
  if (existing) return { booking: existing, created: false };
  throw new Error("The booking could not be saved.");
}

export async function cancelBooking(
  id: string,
  refundAmount: number,
  actorAccountId?: string,
  paymentStatus?: Booking["paymentStatus"],
) {
  const sql = getDatabase();
  const auditEventId = randomUUID();
  const rows = (await sql`
    WITH updated_booking AS (
      UPDATE bookings
      SET
        status = 'cancelled',
        cancelled_at = NOW(),
        refund_amount = ${refundAmount},
        payment_status = COALESCE(${paymentStatus ?? null}, payment_status)
      WHERE id = ${id} AND status <> 'cancelled'
      RETURNING
        id, stripe_payment_intent_id, account_id, stay_slug,
        first_name, last_name, email, phone,
        check_in, check_out, guests, rooms, currency, payment_method, voucher,
        installments, split_payment, stay_name, stay_location, nights,
        subtotal, cleaning_fee, taxes, discount, total, status,
        payment_status, created_at, cancelled_at, refund_amount
    ), audit_event AS (
      INSERT INTO audit_events (
        id, actor_type, actor_id, action, entity_type, entity_id, metadata
      )
      SELECT
        ${auditEventId},
        CASE WHEN ${actorAccountId ?? null}::uuid IS NULL
          THEN 'anonymous' ELSE 'account' END,
        ${actorAccountId ?? null}, 'booking.cancelled', 'booking', id::text,
        jsonb_build_object(
          'refundAmount', refund_amount,
          'currency', currency,
          'paymentStatus', payment_status
        )
      FROM updated_booking
      RETURNING id
    )
    SELECT
      updated_booking.id, updated_booking.stripe_payment_intent_id,
      updated_booking.account_id,
      updated_booking.stay_slug, updated_booking.first_name,
      updated_booking.last_name, updated_booking.email, updated_booking.phone,
      updated_booking.check_in::text AS check_in,
      updated_booking.check_out::text AS check_out,
      updated_booking.guests, updated_booking.rooms, updated_booking.currency,
      updated_booking.payment_method, updated_booking.voucher,
      updated_booking.installments, updated_booking.split_payment,
      updated_booking.stay_name, updated_booking.stay_location,
      updated_booking.nights, updated_booking.subtotal,
      updated_booking.cleaning_fee, updated_booking.taxes,
      updated_booking.discount, updated_booking.total, updated_booking.status,
      updated_booking.payment_status,
      updated_booking.created_at::text AS created_at,
      updated_booking.cancelled_at::text AS cancelled_at,
      updated_booking.refund_amount
    FROM updated_booking
    JOIN audit_event ON TRUE
  `) as DbBookingRow[];

  if (rows[0]) return mapBooking(rows[0]);
  return getBooking(id);
}

export function createBookingId() {
  return randomUUID();
}
