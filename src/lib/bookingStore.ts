import "server-only";

import { randomUUID } from "node:crypto";
import { getDatabase } from "./db";

export type BookingStatus = "confirmed" | "cancelled";

export type BookingInput = {
  accountId?: string;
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
  stayName: string;
  stayLocation: string;
  nights: number;
  subtotal: number;
  cleaningFee: number;
  taxes: number;
  discount: number;
  total: number;
  status: BookingStatus;
  paymentStatus: "demo-approved" | "manual-review" | "blocked";
  createdAt: string;
  cancelledAt?: string;
  refundAmount?: number;
};

type DbBookingRow = {
  id: string;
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
      id, account_      id, account_id, stay_slug, first_name, last_name, email, phone,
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
      id, account_id, stay_slug, first_name, last_name, email, phone,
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
  const rows = (await sql`
    INSERT INTO bookings (
      id, account_id, stay_slug, first_name, last_name, email, phone,
      check_in, check_out, guests, rooms, currency, payment_method,
      voucher, installments, split_payment, stay_name, stay_location,
      nights, subtotal, cleaning_fee, taxes, discount, total,
      status, payment_status, created_at
    ) VALUES (
      ${booking.id}, ${booking.accountId ?? null}, ${booking.staySlug},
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
    RETURNING
      id, account_id, stay_slug, first_name, last_name, email, phone,
      check_in::text AS check_in, check_out::text AS check_out,
      guests, rooms, currency, payment_method, voucher,
      installments, split_payment, stay_name, stay_location, nights,
      subtotal, cleaning_fee, taxes, discount, total, status,
      payment_status, created_at::text AS created_at,
      cancelled_at::text AS cancelled_at, refund_amount
  `) as DbBookingRow[];
  return rows[0] ? mapBooking(rows[0]) : booking;
}

export async function cancelBooking(id: string, refundAmount: number) {
  const sql = getDatabase();
  const rows = (await sql`
    UPDATE bookings
    SET
      status = 'cancelled',
      cancelled_at = NOW(),
      refund_amount = ${refundAmount}
    WHERE id = ${id} AND status <> 'cancelled'
    RETURNING
      id, account_id, stay_slug, first_name, last_name, email, phone,
      check_in::text AS check_in, check_out::text AS check_out,
      guests, rooms, currency, payment_method, voucher,
      installments, split_payment, stay_name, stay_location, nights,
      subtotal, cleaning_fee, taxes, discount, total, status,
      payment_status, created_at::text AS created_at,
      cancelled_at::text AS cancelled_at, refund_amount
  `) as DbBookingRow[];

  if (rows[0]) return mapBooking(rows[0]);
  return getBooking(id);
}

export function createBookingId() {
  return randomUUID();
}
