import { createHash, randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import Stripe from "stripe";
import { getStayBySlug } from "../../../../../data/stays";
import { getSessionAccount } from "../../../../../lib/accountStore";
import { createFraudSignal } from "../../../../../lib/fraudStore";
import { hasDatabaseConnection } from "../../../../../lib/db";
import {
  getActiveAvailabilityHold,
  getAvailability,
  getStayNightlyRates,
  releaseAvailabilityHold,
  validateStayDates,
} from "../../../../../lib/inventoryStore";
import { getIdentityVerification } from "../../../../../lib/identityStore";
import { getRecentBookingCountByEmail } from "../../../../../lib/bookingStore";
import {
  createStayPaymentDraft,
  getStayPaymentDraftByRequestId,
  setStayPaymentIntent,
  StayPaymentDraftConflictError,
} from "../../../../../lib/stayPaymentStore";
import { calculateStayPrice } from "../../../../../lib/stayPricing";
import type { StayCurrency } from "../../../../../lib/stayPricing";
import { getStripeClient, PaymentProviderError } from "../../../../../lib/stripe";
import { completeStayPayment } from "../../../../../lib/stayPayments";

export const runtime = "nodejs";

const supportedCurrencies: readonly StayCurrency[] = ["USD", "EUR", "GBP"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isRequestId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value,
    )
  );
}

function isStayCurrency(value: string): value is StayCurrency {
  return supportedCurrencies.some((currency) => currency === value);
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "The stay payment request contains invalid JSON." },
      { status: 400 },
    );
  }

  if (!isRecord(body)) {
    return NextResponse.json(
      { error: "Enter valid booking and traveler details." },
      { status: 400 },
    );
  }

  const {
    requestId,
    staySlug,
    firstName,
    lastName,
    email,
    phone,
    checkIn,
    checkOut,
    guests,
    rooms,
    currency,
    voucher,
    holdId,
  } = body;
  if (
    !isRequestId(requestId) ||
    typeof staySlug !== "string" ||
    typeof firstName !== "string" ||
    firstName.trim().length < 1 ||
    firstName.trim().length > 100 ||
    typeof lastName !== "string" ||
    lastName.trim().length < 1 ||
    lastName.trim().length > 100 ||
    typeof email !== "string" ||
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
    typeof phone !== "string" ||
    phone.trim().length < 7 ||
    phone.trim().length > 32 ||
    typeof checkIn !== "string" ||
    typeof checkOut !== "string" ||
    !validateStayDates(checkIn, checkOut) ||
    typeof guests !== "number" ||
    !Number.isInteger(guests) ||
    typeof rooms !== "number" ||
    !Number.isInteger(rooms) ||
    rooms < 1 ||
    rooms > 4 ||
    typeof currency !== "string" ||
    !isStayCurrency(currency) ||
    (voucher !== undefined &&
      voucher !== "" &&
      voucher !== "ROAMORA10") ||
    typeof holdId !== "string" ||
    !isRequestId(holdId)
  ) {
    return NextResponse.json(
      { error: "Enter valid booking and traveler details." },
      { status: 400 },
    );
  }

  const stay = getStayBySlug(staySlug);
  if (!stay) {
    return NextResponse.json(
      { error: "The selected stay does not exist." },
      { status: 404 },
    );
  }
  if (guests < 1 || guests > stay.capacity) {
    return NextResponse.json(
      { error: "The guest count exceeds this property's capacity." },
      { status: 400 },
    );
  }

  const checkInDate = new Date(`${checkIn}T00:00:00Z`);
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const nights =
    (new Date(`${checkOut}T00:00:00Z`).getTime() - checkInDate.getTime()) /
    86_400_000;
  if (checkInDate < today || nights > 90) {
    return NextResponse.json(
      { error: "Choose future dates for a stay of 90 nights or fewer." },
      { status: 400 },
    );
  }
  if (!hasDatabaseConnection()) {
    return NextResponse.json(
      { error: "Stay checkout requires the booking database to be configured." },
      { status: 503 },
    );
  }

  const hold = await getActiveAvailabilityHold(holdId);
  if (
    !hold ||
    hold.stay_slug !== staySlug ||
    hold.check_in !== checkIn ||
    hold.check_out !== checkOut ||
    hold.rooms !== rooms
  ) {
    return NextResponse.json(
      { error: "Your room hold has expired. Check availability and try again." },
      { status: 409 },
    );
  }
  const availability = await getAvailability(
    staySlug,
    checkIn,
    checkOut,
    rooms,
    hold.id,
  );
  if (!availability.available) {
    await releaseAvailabilityHold(hold.id);
    return NextResponse.json(
      { error: "Those dates are no longer available. Search again." },
      { status: 409 },
    );
  }

  const cookieStore = await cookies();
  const account = await getSessionAccount(
    cookieStore.get("roamora_session")?.value,
  );
  const nightlyRates = await getStayNightlyRates(
    staySlug,
    checkIn,
    checkOut,
    stay.price,
  );
  const bookingInput = {
    accountId: account?.id,
    holdId,
    staySlug,
    firstName: firstName.trim(),
    lastName: lastName.trim(),
    email: email.trim().toLowerCase(),
    phone: phone.trim(),
    checkIn,
    checkOut,
    guests,
    rooms,
    currency,
    paymentMethod: "card" as const,
    voucher: voucher === "ROAMORA10" ? voucher : undefined,
    installments: false,
    splitPayment: false,
    nightlyRates,
  };
  const price = calculateStayPrice({
    stay,
    nights,
    rooms,
    currency: bookingInput.currency,
    voucher: bookingInput.voucher,
    nightlyRates: bookingInput.nightlyRates,
  });
  const amountMinor = Math.round(price.total * 100);
  if (!Number.isInteger(amountMinor) || amountMinor < 50 || amountMinor > 99_999_999) {
    return NextResponse.json(
      { error: "This stay is outside the supported payment amount range." },
      { status: 422 },
    );
  }

  const { nightlyRates: _nightlyRates, ...requestBookingInput } = bookingInput;
  const requestHash = createHash("sha256")
    .update(JSON.stringify({ bookingInput: requestBookingInput, amountMinor }))
    .digest("hex");
  let draft = await getStayPaymentDraftByRequestId(requestId);
  if (draft && draft.requestHash !== requestHash) {
    return NextResponse.json(
      { error: "Checkout details changed. Restart checkout to continue." },
      { status: 409 },
    );
  }

  if (!draft) {
    const bookingId = randomUUID();
    const identity = account
      ? await getIdentityVerification(account.id)
      : undefined;
    const recentBookings = await getRecentBookingCountByEmail(
      bookingInput.email,
    );
    const forwardedFor = request.headers.get("x-forwarded-for");
    const ipAddress =
      forwardedFor?.split(",")[0]?.trim() ||
      request.headers.get("x-real-ip") ||
      request.headers.get("cf-connecting-ip") ||
      undefined;
    const userAgent = request.headers.get("user-agent") ?? undefined;
    const reasons: string[] = [];
    let score = 0;

    if (price.totalUsd > 1000) {
      score += 35;
      reasons.push("High transaction amount");
    }
    score += 15;
    reasons.push("Card payment");
    if (recentBookings >= 2) {
      score += 35;
      reasons.push("Rapid repeat bookings");
    }
    if (account && account.email !== bookingInput.email) {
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
    let created: Awaited<ReturnType<typeof createStayPaymentDraft>>;
    try {
      created = await createStayPaymentDraft({
        id: bookingId,
        requestId,
        requestHash,
        bookingInput: decision === "block" ? undefined : bookingInput,
        amountMinor,
        currency: bookingInput.currency,
        reviewRequired: decision === "review",
        status: decision === "block" ? "blocked" : "pending",
      });
    } catch (error) {
      if (error instanceof StayPaymentDraftConflictError) {
        return NextResponse.json(
          { error: error.message },
          { status: 409 },
        );
      }
      throw error;
    }
    draft = created.draft;

    if (created.created) {
      await createFraudSignal({
        bookingId: draft.id,
        accountId: account?.id,
        score,
        level,
        reasons,
        decision,
        ipAddress,
        userAgent,
      });
      if (decision === "block") {
        await releaseAvailabilityHold(hold.id);
        return NextResponse.json(
          {
            error:
              "This payment requires additional review and cannot be completed.",
            fraud: { id: draft.id, score, level, decision },
          },
          { status: 422 },
        );
      }
    }
  }

  if (draft.status === "blocked") {
    return NextResponse.json(
      { error: "This payment requires additional review and cannot be completed." },
      { status: 422 },
    );
  }
  if (draft.status !== "pending") {
    return NextResponse.json(
      { error: "This checkout request is no longer active. Restart checkout." },
      { status: 409 },
    );
  }

  let stripe: ReturnType<typeof getStripeClient>;
  try {
    stripe = getStripeClient();
  } catch (error) {
    if (error instanceof PaymentProviderError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    }
    throw error;
  }

  try {
    const paymentIntent = draft.paymentIntentId
      ? await stripe.paymentIntents.retrieve(draft.paymentIntentId)
      : await stripe.paymentIntents.create(
          {
            amount: draft.amountMinor,
            currency: draft.currency.toLowerCase(),
            automatic_payment_methods: { enabled: true },
            description: `Roamora stay booking: ${stay.name}`,
            metadata: {
              bookingType: "stay",
              stayPaymentDraftId: draft.id,
            },
          },
          { idempotencyKey: `stay-intent-${requestId}` },
        );
    if (!paymentIntent.client_secret) {
      throw new PaymentProviderError(
        "Stripe did not return a payment confirmation token.",
        502,
      );
    }
    await setStayPaymentIntent(draft.id, paymentIntent.id);
    if (paymentIntent.status === "succeeded") {
      const completed = await completeStayPayment(paymentIntent);
      if (completed.status === "confirmed") {
        return NextResponse.json({
          bookingId: completed.booking.id,
        });
      }
      return NextResponse.json(
        {
          error:
            completed.status === "refunded"
              ? "The room could not be confirmed and your payment was refunded."
              : "The payment is processing. Please wait for booking confirmation.",
        },
        { status: completed.status === "refunded" ? 409 : 202 },
      );
    }
    if (
      paymentIntent.status === "canceled" ||
      paymentIntent.amount !== draft.amountMinor ||
      paymentIntent.currency !== draft.currency.toLowerCase()
    ) {
      return NextResponse.json(
        { error: "This payment attempt is no longer valid. Restart checkout." },
        { status: 409 },
      );
    }

    return NextResponse.json(
      {
        clientSecret: paymentIntent.client_secret,
        paymentIntentId: paymentIntent.id,
        requestId,
        nightlyRates: draft.bookingInput?.nightlyRates ?? nightlyRates,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof PaymentProviderError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    }
    if (error instanceof Stripe.errors.StripeError) {
      return NextResponse.json(
        { error: "Stripe could not start this payment. Please try again." },
        { status: 503 },
      );
    }
    throw error;
  }
}
