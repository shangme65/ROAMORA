import { NextResponse } from "next/server";
import { getStayBySlug } from "../../../data/stays";
import {
  Booking,
  BookingInput,
  createBooking,
  createBookingId,
} from "../../../lib/bookingStore";

export const runtime = "nodejs";

const currencyRates = {
  USD: 1,
  EUR: 0.92,
  GBP: 0.79,
} as const;

function isValidDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function isBookingInput(value: unknown): value is BookingInput {
  if (!value || typeof value !== "object") return false;
  const input = value as Record<string, unknown>;
  return (
    typeof input.staySlug === "string" &&
    typeof input.firstName === "string" &&
    typeof input.lastName === "string" &&
    typeof input.email === "string" &&
    typeof input.phone === "string" &&
    typeof input.checkIn === "string" &&
    typeof input.checkOut === "string" &&
    typeof input.guests === "number" &&
    typeof input.rooms === "number" &&
    (input.currency === "USD" ||
      input.currency === "EUR" ||
      input.currency === "GBP") &&
    (input.paymentMethod === "card" ||
      input.paymentMethod === "wallet") &&
    typeof input.installments === "boolean" &&
    typeof input.splitPayment === "boolean"
  );
}

export async function POST(request: Request) {
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json(
      { error: "The booking request contains invalid JSON." },
      { status: 400 },
    );
  }

  if (!isBookingInput(input)) {
    return NextResponse.json(
      { error: "The booking request is missing required fields." },
      { status: 400 },
    );
  }

  const stay = getStayBySlug(input.staySlug);
  if (!stay) {
    return NextResponse.json(
      { error: "The selected stay does not exist." },
      { status: 404 },
    );
  }

  const checkIn = new Date(`${input.checkIn}T00:00:00Z`);
  const checkOut = new Date(`${input.checkOut}T00:00:00Z`);
  if (
    !isValidDate(input.checkIn) ||
    !isValidDate(input.checkOut) ||
    checkOut <= checkIn
  ) {
    return NextResponse.json(
      { error: "Check-out must be after check-in." },
      { status: 400 },
    );
  }

  if (
    input.firstName.trim().length === 0 ||
    input.lastName.trim().length === 0 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email) ||
    input.phone.trim().length < 7 ||
    input.guests < 1 ||
    input.guests > stay.capacity ||
    input.rooms < 1
  ) {
    return NextResponse.json(
      { error: "Traveler details or guest capacity are invalid." },
      { status: 400 },
    );
  }

  const nights = Math.round(
    (checkOut.getTime() - checkIn.getTime()) / 86_400_000,
  );
  const subtotal = stay.price * nights;
  const taxes = Math.round(subtotal * stay.taxRate);
  const discount =
    input.voucher?.trim().toUpperCase() === "ROAMORA10"
      ? Math.round(subtotal * 0.1)
      : 0;
  const totalUsd = subtotal + stay.cleaningFee + taxes - discount;
  const total = Math.round(totalUsd * currencyRates[input.currency] * 100) / 100;

  const booking: Booking = {
    ...input,
    id: createBookingId(),
    stayName: stay.name,
    stayLocation: stay.location,
    nights,
    subtotal,
    cleaningFee: stay.cleaningFee,
    taxes,
    discount,
    total,
    status: "confirmed",
    paymentStatus: "demo-approved",
    createdAt: new Date().toISOString(),
  };

  await createBooking(booking);

  return NextResponse.json(
    { booking },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
