import { NextResponse } from "next/server";
import Stripe from "stripe";
import {
  updateFlightBookingPaymentByIntent,
} from "../../../../lib/flightBookingStore";
import {
  getStripeClient,
  PaymentProviderError,
} from "../../../../lib/stripe";
import {
  cancelStayPayment,
  completeStayPayment,
} from "../../../../lib/stayPayments";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const signature = request.headers.get("stripe-signature");
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!signature || !webhookSecret) {
    return NextResponse.json(
      { error: "The Stripe webhook is not configured." },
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

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(
      await request.text(),
      signature,
      webhookSecret,
    );
  } catch (error) {
    if (error instanceof Stripe.errors.StripeSignatureVerificationError) {
      return NextResponse.json(
        { error: "The Stripe webhook signature is invalid." },
        { status: 400 },
      );
    }
    throw error;
  }

  if (event.type === "payment_intent.succeeded") {
    const paymentIntent = event.data.object as Stripe.PaymentIntent;
    if (paymentIntent.metadata.bookingType === "stay") {
      await completeStayPayment(paymentIntent);
    } else {
      await updateFlightBookingPaymentByIntent(
        paymentIntent.id,
        "captured",
      );
    }
  } else if (event.type === "payment_intent.canceled") {
    const paymentIntent = event.data.object as Stripe.PaymentIntent;
    if (paymentIntent.metadata.bookingType === "stay") {
      await cancelStayPayment(paymentIntent);
    } else {
      await updateFlightBookingPaymentByIntent(
        paymentIntent.id,
        "cancelled",
      );
    }
  }

  return NextResponse.json({ received: true });
}
