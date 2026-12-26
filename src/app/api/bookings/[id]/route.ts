import { NextResponse } from "next/server";
import Stripe from "stripe";
import { getStayBySlug } from "../../../../data/stays";
import { cancelBooking, getBooking } from "../../../../lib/bookingStore";
import { getSessionAccount } from "../../../../lib/accountStore";
import {
  getNotificationPreferences,
  queueNotification,
} from "../../../../lib/notificationStore";
import { dispatchNotification } from "../../../../lib/notificationDispatcher";
import { getStripeClient, PaymentProviderError } from "../../../../lib/stripe";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(_request: Request, context: RouteContext) {
  const { id } = await context.params;
  const booking = await getBooking(id);

  if (!booking) {
    return NextResponse.json(
      { error: "Booking not found." },
      { status: 404 },
    );
  }

  return NextResponse.json(
    { booking },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function PATCH(request: Request, context: RouteContext) {
  const { id } = await context.params;
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "The cancellation request contains invalid JSON." },
      { status: 400 },
    );
  }

  if (
    !body ||
    typeof body !== "object" ||
    (body as Record<string, unknown>).status !== "cancelled"
  ) {
    return NextResponse.json(
      { error: "Only cancellation status changes are supported." },
      { status: 400 },
    );
  }

  const existing = await getBooking(id);
  if (!existing) {
    return NextResponse.json(
      { error: "Booking not found." },
      { status: 404 },
    );
  }

  if (existing.status === "cancelled") {
    return NextResponse.json(
      { booking: existing },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const stay = getStayBySlug(existing.staySlug);
  if (!stay) {
    return NextResponse.json(
      { error: "The booked stay no longer exists." },
      { status: 409 },
    );
  }

  const refundAmount = stay.freeCancellation
    ? existing.total
    : Math.round(existing.total * 0.5 * 100) / 100;
  let paymentStatus = existing.paymentStatus;

  if (existing.paymentIntentId) {
    let stripe;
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

    const refundAmountMinor = Math.round(refundAmount * 100);
    try {
      const paymentIntent = await stripe.paymentIntents.retrieve(
        existing.paymentIntentId,
      );
      if (
        paymentIntent.status !== "succeeded" ||
        paymentIntent.currency !== existing.currency.toLowerCase() ||
        paymentIntent.amount_received !== Math.round(existing.total * 100) ||
        refundAmountMinor <= 0
      ) {
        return NextResponse.json(
          { error: "The payment could not be verified for a refund." },
          { status: 409 },
        );
      }

      await stripe.refunds.create(
        {
          payment_intent: paymentIntent.id,
          amount: refundAmountMinor,
        },
        { idempotencyKey: `stay-cancel-${existing.id}` },
      );
    } catch (error) {
      if (error instanceof Stripe.errors.StripeError) {
        return NextResponse.json(
          { error: "The refund could not be processed. Please retry." },
          { status: 503 },
        );
      }
      throw error;
    }
    paymentStatus =
      refundAmount >= existing.total ? "refunded" : "partially-refunded";
  }

  const cookieStore = await (await import("next/headers")).cookies();
  const account = await getSessionAccount(
    cookieStore.get("roamora_session")?.value,
  );
  const booking = await cancelBooking(
    id,
    refundAmount,
    account?.id,
    paymentStatus,
  );

  if (account) {
    const preferences = await getNotificationPreferences(account.id);
    const messages: Array<{
      channel: "email" | "sms" | "push";
      recipient: string;
      subject?: string;
      body: string;
    }> = [];
    if (preferences.emailEnabled) {
      messages.push({
        channel: "email",
        recipient: account.email,
        subject: `Booking cancelled: ${existing.stayName}`,
        body: `Booking ${existing.id} has been cancelled. Refund amount: ${refundAmount}.`,
      });
    }
    if (preferences.smsEnabled && preferences.phone) {
      messages.push({
        channel: "sms",
        recipient: preferences.phone,
        body: `Roamora booking ${existing.id} was cancelled.`,
      });
    }
    if (preferences.pushEnabled && preferences.pushSubscription) {
      messages.push({
        channel: "push",
        recipient: account.id,
        subject: "Booking cancelled",
        body: `${existing.stayName} booking was cancelled.`,
      });
    }
    await Promise.all(
      messages.map(async (message) => {
        const notification = await queueNotification({
          accountId: account.id,
          bookingId: existing.id,
          channel: message.channel,
          eventType: "booking.cancelled",
          recipient: message.recipient,
          subject: message.subject,
          body: message.body,
        });
        if (notification) await dispatchNotification(notification);
      }),
    );
  }

  return NextResponse.json(
    { booking },
    { headers: { "Cache-Control": "no-store" } },
  );
}
