import "server-only";

import Stripe from "stripe";
import { getStayBySlug } from "../data/stays";
import { createBooking, getBookingByPaymentIntent } from "./bookingStore";
import type { Booking } from "./bookingStore";
import {
  getActiveAvailabilityHold,
  getAvailability,
  releaseAvailabilityHold,
} from "./inventoryStore";
import {
  finishStayPaymentDraft,
  getStayPaymentDraftById,
  setStayPaymentIntent,
} from "./stayPaymentStore";
import { calculateStayPrice } from "./stayPricing";
import { getStripeClient } from "./stripe";
import {
  getNotificationPreferences,
  queueNotification,
} from "./notificationStore";
import { dispatchNotification } from "./notificationDispatcher";

type StayPaymentResult =
  | { status: "confirmed"; booking: Booking; created: boolean }
  | { status: "refunded" }
  | { status: "pending" };

async function refundAndRelease(
  paymentIntent: Stripe.PaymentIntent,
  draftId: string,
  holdId?: string,
) {
  const stripe = getStripeClient();
  await stripe.refunds.create(
    { payment_intent: paymentIntent.id },
    { idempotencyKey: `stay-refund-${paymentIntent.id}` },
  );
  await finishStayPaymentDraft(draftId, "refunded");
  if (holdId) await releaseAvailabilityHold(holdId);
}

async function notifyBooking(booking: Booking) {
  if (!booking.accountId) return;
  const preferences = await getNotificationPreferences(booking.accountId);
  const messages: Array<{
    channel: "email" | "sms" | "push";
    recipient: string;
    subject?: string;
    body: string;
  }> = [];

  if (preferences.emailEnabled) {
    messages.push({
      channel: "email",
      recipient: booking.email,
      subject: `Booking confirmed: ${booking.stayName}`,
      body: `Your booking ${booking.id} for ${booking.stayName} is confirmed.`,
    });
  }
  if (preferences.smsEnabled && preferences.phone) {
    messages.push({
      channel: "sms",
      recipient: preferences.phone,
      body: `Roamora booking ${booking.id} for ${booking.stayName} is confirmed.`,
    });
  }
  if (preferences.pushEnabled && preferences.pushSubscription) {
    messages.push({
      channel: "push",
      recipient: booking.accountId,
      subject: "Booking confirmed",
      body: `${booking.stayName} — ${booking.checkIn} to ${booking.checkOut}`,
    });
  }

  await Promise.all(
    messages.map(async (message) => {
      const notification = await queueNotification({
        accountId: booking.accountId,
        bookingId: booking.id,
        channel: message.channel,
        eventType: "booking.confirmed",
        recipient: message.recipient,
        subject: message.subject,
        body: message.body,
      });
      if (notification) await dispatchNotification(notification);
    }),
  );
}

export async function completeStayPayment(
  paymentIntent: Stripe.PaymentIntent,
): Promise<StayPaymentResult> {
  const draftId = paymentIntent.metadata.stayPaymentDraftId;
  if (!draftId || paymentIntent.metadata.bookingType !== "stay") {
    throw new Error("The Stripe payment is not linked to a stay booking.");
  }

  const draft = await getStayPaymentDraftById(draftId);
  if (!draft) {
    throw new Error("The stay payment draft could not be found.");
  }
  if (
    (draft.paymentIntentId && draft.paymentIntentId !== paymentIntent.id) ||
    paymentIntent.amount !== draft.amountMinor ||
    paymentIntent.currency !== draft.currency.toLowerCase()
  ) {
    throw new Error("The Stripe payment does not match the stay booking.");
  }
  if (!draft.paymentIntentId) {
    await setStayPaymentIntent(draft.id, paymentIntent.id);
  }
  const existing = await getBookingByPaymentIntent(paymentIntent.id);
  if (existing) {
    if (draft.status === "pending") {
      if (draft.bookingInput?.holdId) {
        await releaseAvailabilityHold(draft.bookingInput.holdId);
      }
      await finishStayPaymentDraft(draft.id, "confirmed");
    }
    return { status: "confirmed", booking: existing, created: false };
  }
  if (draft.status === "confirmed") {
    throw new Error("The confirmed stay booking could not be loaded.");
  }
  if (paymentIntent.status !== "succeeded") {
    return { status: "pending" };
  }

  const bookingInput = draft.bookingInput;
  if (draft.status === "refunded") return { status: "refunded" };
  if (draft.status !== "pending") {
    await refundAndRelease(
      paymentIntent,
      draft.id,
      bookingInput?.holdId,
    );
    return { status: "refunded" };
  }
  if (!bookingInput?.holdId) {
    throw new Error("The stay payment draft is missing its booking details.");
  }
  const { nightlyRates, ...bookingDetails } = bookingInput;
  const stay = getStayBySlug(bookingInput.staySlug);
  const hold = await getActiveAvailabilityHold(bookingInput.holdId);
  if (
    !stay ||
    !hold ||
    hold.stay_slug !== bookingInput.staySlug ||
    hold.check_in !== bookingInput.checkIn ||
    hold.check_out !== bookingInput.checkOut ||
    hold.rooms !== bookingInput.rooms
  ) {
    await refundAndRelease(paymentIntent, draft.id, bookingInput.holdId);
    return { status: "refunded" };
  }

  const nights =
    (new Date(`${bookingInput.checkOut}T00:00:00Z`).getTime() -
      new Date(`${bookingInput.checkIn}T00:00:00Z`).getTime()) /
    86_400_000;
  const price = calculateStayPrice({
    stay,
    nights,
    rooms: bookingInput.rooms,
    currency: bookingInput.currency,
    voucher: bookingInput.voucher,
    nightlyRates,
  });
  if (Math.round(price.total * 100) !== draft.amountMinor) {
    await refundAndRelease(paymentIntent, draft.id, bookingInput.holdId);
    return { status: "refunded" };
  }

  const availability = await getAvailability(
    stay.slug,
    bookingInput.checkIn,
    bookingInput.checkOut,
    bookingInput.rooms,
    hold.id,
  );
  if (!availability.available) {
    await refundAndRelease(paymentIntent, draft.id, bookingInput.holdId);
    return { status: "refunded" };
  }

  const booking: Booking = {
    ...bookingDetails,
    id: draft.id,
    paymentIntentId: paymentIntent.id,
    stayName: stay.name,
    stayLocation: stay.location,
    nights,
    subtotal: price.subtotal,
    cleaningFee: price.cleaningFee,
    taxes: price.taxes,
    discount: price.discount,
    total: price.total,
    status: "confirmed",
    paymentStatus: draft.reviewRequired ? "manual-review" : "paid",
    createdAt: new Date().toISOString(),
  };
  const result = await createBooking(booking);
  await finishStayPaymentDraft(draft.id, "confirmed");
  await releaseAvailabilityHold(bookingInput.holdId);
  if (result.created) await notifyBooking(result.booking);

  return {
    status: "confirmed",
    booking: result.booking,
    created: result.created,
  };
}

export async function cancelStayPayment(
  paymentIntent: Stripe.PaymentIntent,
) {
  const draftId = paymentIntent.metadata.stayPaymentDraftId;
  if (!draftId || paymentIntent.metadata.bookingType !== "stay") return;
  const draft = await getStayPaymentDraftById(draftId);
  if (!draft) throw new Error("The stay payment draft could not be found.");
  if (draft.paymentIntentId && draft.paymentIntentId !== paymentIntent.id) {
    throw new Error("The cancelled Stripe payment does not match its draft.");
  }
  if (draft.bookingInput?.holdId) {
    await releaseAvailabilityHold(draft.bookingInput.holdId);
  }
  await finishStayPaymentDraft(draft.id, "cancelled");
}
