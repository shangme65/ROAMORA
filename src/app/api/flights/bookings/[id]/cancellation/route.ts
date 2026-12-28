import { NextResponse } from "next/server";
import Stripe from "stripe";
import { duffelGet, duffelPost, FlightProviderError } from "../../../../../../lib/duffel";
import {
  getFlightBooking,
  recordFlightCancellation,
  updateFlightRefundStatus,
  type FlightBooking,
} from "../../../../../../lib/flightBookingStore";
import { getStripeClient, PaymentProviderError } from "../../../../../../lib/stripe";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };
type CancellationRequest = { accessToken: string; action: "quote" | "confirm" | "retry-refund"; quoteId?: string };
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

function isCancellationRequest(value: unknown): value is CancellationRequest {
  return isRecord(value) && typeof value.accessToken === "string" && value.accessToken.length <= 200 && (value.action === "quote" || value.action === "confirm" || value.action === "retry-refund") && (value.quoteId === undefined || typeof value.quoteId === "string");
}

function errorResponse(error: unknown) {
  if (error instanceof FlightProviderError || error instanceof PaymentProviderError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  throw error;
}

function parseRefund(data: Record<string, unknown>, booking: FlightBooking, checkExpiry = true) {
  if (typeof data.id !== "string" || typeof data.order_id !== "string" || data.order_id !== booking.providerOrderId) {
    throw new FlightProviderError("Duffel returned an invalid cancellation quote.", 502);
  }
  const rawAmount = data.refund_amount;
  const amount = rawAmount === null ? 0 : typeof rawAmount === "string" ? Number(rawAmount) : NaN;
  const currency = typeof data.refund_currency === "string" ? data.refund_currency : booking.currency;
  const refundTo = typeof data.refund_to === "string" ? data.refund_to : "";
  if (!Number.isFinite(amount) || amount < 0 || amount > booking.total || !/^[A-Z]{3}$/.test(currency)) {
    throw new FlightProviderError("The cancellation refund quote is invalid. Contact support before proceeding.", 502);
  }
  if (amount > 0 && (currency !== booking.currency || (refundTo !== "balance" && refundTo !== "original_form_of_payment"))) {
    throw new FlightProviderError("This airline offers a refund method ROAMORA cannot automatically return to your card. Contact support for help cancelling this flight.", 422);
  }
  if (amount === 0 && refundTo && refundTo !== "balance" && refundTo !== "original_form_of_payment") {
    throw new FlightProviderError("This cancellation creates a refund or credit ROAMORA cannot automatically return to your card. Contact support for help cancelling this flight.", 422);
  }
  const expiresAt = typeof data.expires_at === "string" ? data.expires_at : undefined;
  if (checkExpiry && expiresAt && Date.parse(expiresAt) <= Date.now()) {
    throw new FlightProviderError("The cancellation quote expired. Request a new quote.", 409);
  }
  return { id: data.id, amount, currency, refundTo, expiresAt };
}

async function refundCustomer(booking: FlightBooking) {
  const amount = booking.refundAmount ?? 0;
  if (amount <= 0) return { ok: true as const, amount: 0 };
  if (!booking.providerCancellationId || !booking.providerOrderId) {
    throw new FlightProviderError("The cancellation record is incomplete. Contact support before retrying.", 503);
  }
  try {
    const stripe = getStripeClient();
    const paymentIntent = await stripe.paymentIntents.retrieve(booking.paymentIntentId);
    if (paymentIntent.status !== "succeeded" || paymentIntent.currency !== booking.currency.toLowerCase() || paymentIntent.amount_received !== Math.round(booking.total * 100)) {
      throw new FlightProviderError("The original card payment could not be verified for refund. Contact support.", 503);
    }
    const amountMinor = Math.round(amount * 100);
    const existingRefunds = await stripe.refunds.list({ payment_intent: booking.paymentIntentId, limit: 100 });
    const existingRefund = existingRefunds.data.find((refund) => refund.metadata?.roamora_flight_booking_id === booking.id);
    if (existingRefund) {
      if (existingRefund.amount !== amountMinor || existingRefund.currency !== booking.currency.toLowerCase() || existingRefund.status === "failed" || existingRefund.status === "canceled") {
        throw new FlightProviderError("A previous card refund attempt needs support review before another refund can be issued.", 503);
      }
    } else {
      const createdRefund = await stripe.refunds.create(
        {
          payment_intent: booking.paymentIntentId,
          amount: amountMinor,
          metadata: { roamora_flight_booking_id: booking.id },
        },
        { idempotencyKey: `flight-cancel-refund-${booking.id}` },
      );
      if (createdRefund.status === "failed" || createdRefund.status === "canceled") {
        throw new FlightProviderError("The card refund failed at Stripe and needs support review.", 503);
      }
    }
    await updateFlightRefundStatus(booking.id, "refunded");
    return { ok: true as const, amount };
  } catch (error) {
    await updateFlightRefundStatus(booking.id, "failed");
    if (error instanceof FlightProviderError || error instanceof PaymentProviderError) throw error;
    if (error instanceof Stripe.errors.StripeError) throw new FlightProviderError("The airline cancellation is complete, but the card refund could not be confirmed. Contact support before trying again.", 503);
    throw error;
  }
}

export async function POST(request: Request, context: RouteContext) {
  const { id } = await context.params;
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "The cancellation request contains invalid JSON." }, { status: 400 }); }
  if (!isCancellationRequest(body)) return NextResponse.json({ error: "Provide a valid booking access token and cancellation action." }, { status: 400 });
  const booking = await getFlightBooking(id, body.accessToken);
  if (!booking) return NextResponse.json({ error: "Flight booking not found." }, { status: 404 });
  if (booking.status === "cancelled") {
    if ((body.action === "retry-refund" || body.action === "confirm") && booking.refundAmount && booking.refundAmount > 0 && booking.refundStatus !== "refunded") {
      try {
        const refund = await refundCustomer(booking);
        return NextResponse.json({ cancellationComplete: true, refundAmount: refund.amount, currency: booking.currency }, { headers: { "Cache-Control": "no-store" } });
      } catch (error) { return errorResponse(error); }
    }
    return NextResponse.json({ booking, cancellationComplete: true, refundAmount: booking.refundAmount ?? 0, currency: booking.currency }, { headers: { "Cache-Control": "no-store" } });
  }
  if (body.action === "retry-refund") return NextResponse.json({ error: "This flight does not have a pending cancellation refund." }, { status: 409 });
  if (booking.status !== "confirmed" || booking.paymentStatus !== "captured" || !booking.providerOrderId) return NextResponse.json({ error: "This flight cannot be cancelled online. Contact Roamora support." }, { status: 409 });

  try {
    if (body.action === "quote") {
      const orderResponse = await duffelGet(`/air/orders/${encodeURIComponent(booking.providerOrderId)}`);
      if (!isRecord(orderResponse) || !isRecord(orderResponse.data) || !Array.isArray(orderResponse.data.available_actions)) throw new FlightProviderError("Duffel returned an invalid order status.", 502);
      if (!orderResponse.data.available_actions.includes("cancel")) return NextResponse.json({ error: "This airline order cannot be cancelled through the API. Contact Roamora support to request a cancellation quote." }, { status: 422 });
      const quoteResponse = await duffelPost("/air/order_cancellations", { data: { order_id: booking.providerOrderId } });
      if (!isRecord(quoteResponse) || !isRecord(quoteResponse.data)) throw new FlightProviderError("Duffel returned an invalid cancellation quote.", 502);
      const quote = parseRefund(quoteResponse.data, booking);
      return NextResponse.json({ quote: { id: quote.id, refundAmount: quote.amount, currency: quote.currency, refundTo: quote.refundTo, expiresAt: quote.expiresAt } }, { headers: { "Cache-Control": "no-store" } });
    }

    if (!body.quoteId || !/^ore_[A-Za-z0-9]+$/.test(body.quoteId)) return NextResponse.json({ error: "Request a current cancellation quote before confirming." }, { status: 400 });
    const quoteResponse = await duffelGet(`/air/order_cancellations/${encodeURIComponent(body.quoteId)}`);
    if (!isRecord(quoteResponse) || !isRecord(quoteResponse.data)) throw new FlightProviderError("Duffel returned an invalid cancellation quote.", 502);
    const alreadyConfirmed = typeof quoteResponse.data.confirmed_at === "string";
    const quote = parseRefund(quoteResponse.data, booking, !alreadyConfirmed);
    if (quote.id !== body.quoteId) throw new FlightProviderError("The cancellation quote does not match this request.", 409);
    let cancellationData = quoteResponse.data;
    if (!alreadyConfirmed) {
      const confirmedResponse = await duffelPost(`/air/order_cancellations/${encodeURIComponent(quote.id)}/actions/confirm`, undefined);
      if (!isRecord(confirmedResponse) || !isRecord(confirmedResponse.data) || typeof confirmedResponse.data.confirmed_at !== "string") {
        return NextResponse.json({ error: "Duffel may have cancelled the airline order but did not return a clear confirmation. Retry this confirmation once; if it still fails, contact Roamora support." }, { status: 503 });
      }
      cancellationData = confirmedResponse.data;
    }
    const confirmedQuote = parseRefund(cancellationData, booking, false);
    const refundStatus = confirmedQuote.amount > 0 ? "pending" : "not_required";
    const recorded = await recordFlightCancellation({ id: booking.id, providerCancellationId: confirmedQuote.id, refundAmount: confirmedQuote.amount, refundStatus });
    if (!recorded) return NextResponse.json({ error: "The airline cancellation was confirmed, but Roamora could not update the booking record. Contact support before retrying." }, { status: 503 });
    if (confirmedQuote.amount === 0) return NextResponse.json({ cancellationComplete: true, refundAmount: 0 }, { headers: { "Cache-Control": "no-store" } });

    try {
      const refund = await refundCustomer({ ...booking, status: "cancelled", refundAmount: confirmedQuote.amount, providerCancellationId: confirmedQuote.id });
      return NextResponse.json({ cancellationComplete: true, refundAmount: refund.amount, currency: confirmedQuote.currency }, { headers: { "Cache-Control": "no-store" } });
    } catch (error) {
      if (error instanceof FlightProviderError || error instanceof PaymentProviderError) return NextResponse.json({ error: `The airline cancellation is complete, but the card refund needs support: ${error.message}` }, { status: 503 });
      throw error;
    }
  } catch (error) {
    return errorResponse(error);
  }
}
