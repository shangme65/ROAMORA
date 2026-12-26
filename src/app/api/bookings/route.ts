import { NextResponse } from "next/server";
import Stripe from "stripe";
import { hasDatabaseConnection } from "../../../lib/db";
import { completeStayPayment } from "../../../lib/stayPayments";
import { getStripeClient, PaymentProviderError } from "../../../lib/stripe";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "The booking confirmation request contains invalid JSON." },
      { status: 400 },
    );
  }

  const paymentIntentId =
    body && typeof body === "object"
      ? (body as Record<string, unknown>).paymentIntentId
      : undefined;
  if (
    typeof paymentIntentId !== "string" ||
    !/^pi_[A-Za-z0-9]+$/.test(paymentIntentId)
  ) {
    return NextResponse.json(
      { error: "A valid Stripe payment is required to confirm this booking." },
      { status: 400 },
    );
  }
  if (!hasDatabaseConnection()) {
    return NextResponse.json(
      { error: "Booking confirmation requires the booking database." },
      { status: 503 },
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

  let paymentIntent: Stripe.PaymentIntent;
  try {
    paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId);
  } catch (error) {
    if (error instanceof Stripe.errors.StripeError) {
      return NextResponse.json(
        { error: "Stripe could not verify the booking payment." },
        { status: 503 },
      );
    }
    throw error;
  }

  const result = await completeStayPayment(paymentIntent);
  if (result.status === "refunded") {
    return NextResponse.json(
      {
        error:
          "The room could not be confirmed. Your payment has been refunded.",
      },
      { status: 409 },
    );
  }
  if (result.status === "pending") {
    return NextResponse.json(
      {
        pending: true,
        message: "Payment is processing. Your booking will update shortly.",
      },
      { status: 202 },
    );
  }

  return NextResponse.json(
    {
      booking: { id: result.booking.id },
      url: `/bookings/${result.booking.id}`,
    },
    {
      status: result.created ? 201 : 200,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
