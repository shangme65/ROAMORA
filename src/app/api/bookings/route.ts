import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getStayBySlug } from "../../../data/stays";
import {
  Booking,
  BookingInput,
  createBooking,
  createBookingId,
  getRecentBookingCountByEmail,
} from "../../../lib/bookingStore";
import { getSessionAccount } from "../../../lib/accountStore";
import { createFraudSignal } from "../../../lib/fraudStore";
import { getIdentityVerification } from "../../../lib/identityStore";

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

  const cookieStore = await cookies();
  const account = await getSessionAccount(
    cookieStore.get("roamora_session")?.value,
  );
  const identity = account
    ? await getIdentityVerification(account.id)
    : undefined;
  const recentBookings = await getRecentBookingCountByEmail(input.email);
  const forwardedFor = request.headers.get("x-forwarded-for");
  const ipAddress =
    forwardedFor?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    request.headers.get("cf-connecting-ip") ||
    undefined;
  const userAgent = request.headers.get("user-agent") ?? undefined;
  const reasons: string[] = [];
  let score = 0;

  if (totalUsd > 1000) {
    score += 35;
    reasons.push("High transaction amount");
  }
  if (input.paymentMethod === "card") {
    score += 15;
    reasons.push("Card payment");
  }
  if (recentBookings >= 2) {
    score += 35;
    reasons.push("Rapid repeat bookings");
  }
  if (account && account.email !== input.email.trim().toLowerCase()) {
    score += 40;
    reasons.push("Account and traveler email mismatch");
  }
  if (!account) {
    score += 10;
    reasons.push("Guest checkout");
  }
  if (!ipAddress) {
    score += 10;
    reasons.push("Missing request IP");
  }
  if (!userAgent) {
    score += 10;
    reasons.push("Missing user agent");
  }
  if (identity?.status === "verified") {
    score = Math.max(0, score - 15);
  } else if (account) {
    score += 10;
    reasons.push("Identity verification not completed");
  }

  score = Math.min(100, score);
  const reviewThreshold = Number(
    process.env.FRAUD_REVIEW_THRESHOLD ?? "40",
  );
  const blockThreshold = Number(
    process.env.FRAUD_BLOCK_THRESHOLD ?? "70",
  );
  const decision =
    score >= blockThreshold
      ? "block"
      : score >= reviewThreshold
        ? "review"
        : "allow";
  const level =
    score >= blockThreshold
      ? "high"
      : score >= reviewThreshold
        ? "medium"
        : "low";
  const bookingId = createBookingId();
  const fraudSignal = await createFraudSignal({
    bookingId,
    accountId: account?.id,
    score,
    level,
    reasons,
    decision,
    ipAddress,
    userAgent,
  });

  if (decision === "block") {
    return NextResponse.json(
      {
        error:
          "This payment requires additional review and cannot be completed.",
        fraud: {
          id: fraudSignal?.id,
          score,
          level,
          decision,
        },
      },
      { status: 422 },
    );
  }

  const booking: Booking = {
    ...input,
    accountId: account?.id,
    id: bookingId,
    stayName: stay.name,
    stayLocation: stay.location,
    nights,
    subtotal,
    cleaningFee: stay.cleaningFee,
    taxes,
    discount,
    total,
    status: "confirmed",
    paymentStatus:
      decision === "review" ? "manual-review" : "demo-approved",
    createdAt: new Date().toISOString(),
  };

  await createBooking(booking);

  return NextResponse.json(
    { booking, fraud: { score, level, decision } },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
