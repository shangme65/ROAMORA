import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { FlightProviderError } from "../../../../../lib/amadeus";
import { priceFlightOffer } from "../../../../../lib/amadeusFlights";
import { hasDatabaseConnection } from "../../../../../lib/db";
import { validateFlightBookingDetails } from "../../../../../lib/flightBookingValidation";
import {
  getStripeClient,
  PaymentProviderError,
} from "../../../../../lib/stripe";

export const runtime = "nodejs";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "The flight payment request contains invalid JSON." },
      { status: 400 },
    );
  }
  if (
    !isRecord(body) ||
    typeof body.offerToken !== "string" ||
    body.offerToken.length > 100_000 ||
    typeof body.acceptedAmount !== "number" ||
    !Number.isFinite(body.acceptedAmount) ||
    body.currency !== "USD" ||
    typeof body.requestId !== "string" ||
    !/^[0-9a-f-]{36}$/i.test(body.requestId) ||
    !Array.isArray(body.travelers)
  ) {
    return NextResponse.json(
      { error: "Provide a valid offer, fare, and checkout request ID." },
      { status: 400 },
    );
  }
  if (!hasDatabaseConnection()) {
    return NextResponse.json(
      { error: "Flight checkout requires the booking database to be configured." },
      { status: 503 },
    );
  }

  try {
    const priced = await priceFlightOffer(body.offerToken);
    validateFlightBookingDetails(
      body.travelers,
      body.email,
      body.countryCallingCode,
      body.phoneNumber,
      priced.offer,
    );
    if (priced.currency !== "USD") {
      return NextResponse.json(
        {
          error:
            "Flight payment is currently available only for USD fares. Choose another offer or contact support.",
        },
        { status: 422 },
      );
    }

    if (Math.round(priced.amount * 100) !== Math.round(body.acceptedAmount * 100)) {
      return NextResponse.json(
        {
          error: "The fare changed. Review the new total before continuing.",
          updatedOffer: {
            amount: priced.amount,
            currency: priced.currency,
            bookingToken: priced.bookingToken,
          },
        },
        { status: 409 },
      );
    }

    const amount = Math.round(priced.amount * 100);
    if (amount < 50 || amount > 99_999_999) {
      return NextResponse.json(
        { error: "This flight fare is outside the supported payment range." },
        { status: 422 },
      );
    }

    const stripe = getStripeClient();
    const offerId =
      typeof priced.offer.id === "string" ? priced.offer.id : "unknown";
    const paymentIntent = await stripe.paymentIntents.create(
      {
        amount,
        currency: "usd",
        capture_method: "manual",
        allowed_payment_method_types: ["card"],
        description: "ROAMORA flight reservation",
        metadata: {
          offerTokenHash: createHash("sha256")
            .update(priced.bookingToken)
            .digest("hex"),
          offerId,
        },
      },
      { idempotencyKey: `flight-intent-${body.requestId}` },
    );
    if (!paymentIntent.client_secret) {
      throw new PaymentProviderError(
        "Stripe did not return a payment confirmation token.",
        502,
      );
    }

    return NextResponse.json(
      {
        clientSecret: paymentIntent.client_secret,
        paymentIntentId: paymentIntent.id,
        bookingToken: priced.bookingToken,
        amount: priced.amount,
        currency: priced.currency,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof FlightProviderError || error instanceof PaymentProviderError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    }
    throw error;
  }
}
