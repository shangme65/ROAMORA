import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import Stripe from "stripe";
import { FlightProviderError, postAmadeusJson } from "../../../../lib/amadeus";
import {
  isRecordValue,
  priceFlightOffer,
} from "../../../../lib/amadeusFlights";
import { hasDatabaseConnection } from "../../../../lib/db";
import {
  createFlightBookingAccessToken,
  createFlightBookingId,
  createPendingFlightBooking,
  failFlightBooking,
  getFlightBookingByPaymentIntent,
  updateFlightBookingPayment,
  updateFlightBookingProviderOrder,
} from "../../../../lib/flightBookingStore";
import { validateFlightBookingDetails } from "../../../../lib/flightBookingValidation";
import {
  getStripeClient,
  PaymentProviderError,
} from "../../../../lib/stripe";
import type { FlightLeg } from "../../../../types/flights";

export const runtime = "nodejs";

type BookingRequest = {
  paymentIntentId: string;
  offerToken: string;
  travelers: unknown[];
  email: string;
  countryCallingCode: string;
  phoneNumber: string;
};

function isBookingRequest(value: unknown): value is BookingRequest {
  return (
    isRecordValue(value) &&
    typeof value.paymentIntentId === "string" &&
    /^pi_[A-Za-z0-9]+$/.test(value.paymentIntentId) &&
    typeof value.offerToken === "string" &&
    value.offerToken.length <= 100_000 &&
    Array.isArray(value.travelers) &&
    typeof value.email === "string" &&
    typeof value.countryCallingCode === "string" &&
    typeof value.phoneNumber === "string"
  );
}

function getFlightSummary(offer: Record<string, unknown>) {
  if (!Array.isArray(offer.itineraries) || offer.itineraries.length === 0) {
    throw new FlightProviderError(
      "Amadeus returned an invalid flight itinerary.",
      502,
    );
  }
  const legs: FlightLeg[] = offer.itineraries.map((itinerary) => {
    if (
      !isRecordValue(itinerary) ||
      !Array.isArray(itinerary.segments) ||
      itinerary.segments.length === 0
    ) {
      throw new FlightProviderError(
        "Amadeus returned an invalid flight itinerary.",
        502,
      );
    }
    const first = itinerary.segments[0];
    const last = itinerary.segments[itinerary.segments.length - 1];
    const departure = isRecordValue(first) && isRecordValue(first.departure)
      ? first.departure
      : undefined;
    const arrival =
      isRecordValue(last) && isRecordValue(last.arrival) ? last.arrival : undefined;
    const duration =
      typeof itinerary.duration === "string"
        ? itinerary.duration.match(
            /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)$/,
          )
        : undefined;
    const durationMinutes = duration
      ? Number(duration[1] ?? 0) * 1440 +
        Number(duration[2] ?? 0) * 60 +
        Number(duration[3] ?? 0)
      : 0;
    if (
      !departure ||
      !arrival ||
      typeof departure.iataCode !== "string" ||
      !/^[A-Z]{3}$/.test(departure.iataCode) ||
      typeof arrival.iataCode !== "string" ||
      !/^[A-Z]{3}$/.test(arrival.iataCode) ||
      typeof departure.at !== "string" ||
      typeof arrival.at !== "string" ||
      !Number.isFinite(Date.parse(departure.at)) ||
      !Number.isFinite(Date.parse(arrival.at)) ||
      durationMinutes < 1
    ) {
      throw new FlightProviderError(
        "Amadeus returned incomplete flight details.",
        502,
      );
    }
    return {
      originCode: departure.iataCode,
      destinationCode: arrival.iataCode,
      departureAt: departure.at,
      arrivalAt: arrival.at,
      durationMinutes,
      stops: Math.max(0, itinerary.segments.length - 1),
    };
  });
  const airlineCodes = offer.validatingAirlineCodes;
  const airline =
    Array.isArray(airlineCodes) &&
    typeof airlineCodes[0] === "string" &&
    /^[A-Z0-9]{2}$/.test(airlineCodes[0])
      ? airlineCodes[0]
      : undefined;
  if (!airline) {
    throw new FlightProviderError(
      "Amadeus returned an invalid validating airline.",
      502,
    );
  }
  return { airline, legs };
}

async function cancelAuthorization(
  stripe: ReturnType<typeof getStripeClient>,
  paymentIntentId: string,
) {
  await stripe.paymentIntents.cancel(paymentIntentId);
}

function confirmationUrl(request: Request, id: string) {
  const accessToken = createFlightBookingAccessToken(id);
  const url = new URL(`/flights/booking/${id}`, request.url);
  url.searchParams.set("access", accessToken);
  return url.toString();
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "The flight booking request contains invalid JSON." },
      { status: 400 },
    );
  }
  if (!isBookingRequest(body)) {
    return NextResponse.json(
      { error: "Provide valid traveler details and a secure payment authorization." },
      { status: 400 },
    );
  }
  if (!hasDatabaseConnection()) {
    return NextResponse.json(
      { error: "Flight booking requires the booking database to be configured." },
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
  let paymentIntent;
  try {
    paymentIntent = await stripe.paymentIntents.retrieve(body.paymentIntentId);
  } catch (error) {
    if (error instanceof Stripe.errors.StripeError) {
      return NextResponse.json(
        { error: "Stripe could not verify the payment authorization." },
        { status: 503 },
      );
    }
    throw error;
  }

  const tokenHash = createHash("sha256").update(body.offerToken).digest("hex");
  if (paymentIntent.metadata.offerTokenHash !== tokenHash) {
    return NextResponse.json(
      { error: "The payment authorization does not match this flight offer." },
      { status: 400 },
    );
  }

  const existing = await getFlightBookingByPaymentIntent(paymentIntent.id);
  if (existing) {
    if (existing.status === "confirmed") {
      return NextResponse.json(
        {
          url: confirmationUrl(request, existing.id),
          booking: existing,
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.json(
      {
        error:
          "This payment authorization already has a booking request in progress. Do not retry with a new payment; contact support.",
      },
      { status: 409 },
    );
  }

  if (
    paymentIntent.status !== "requires_capture" ||
    paymentIntent.capture_method !== "manual"
  ) {
    return NextResponse.json(
      { error: "The payment has not been securely authorized for this booking." },
      { status: 409 },
    );
  }

  let priced;
  try {
    priced = await priceFlightOffer(body.offerToken);
  } catch (error) {
    if (error instanceof FlightProviderError) {
      try {
        await cancelAuthorization(stripe, paymentIntent.id);
      } catch {
        return NextResponse.json(
          {
            error:
              "The fare could not be confirmed and the card hold could not be released. Contact support before retrying.",
          },
          { status: 503 },
        );
      }
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    }
    throw error;
  }

  if (
    priced.currency !== "USD" ||
    paymentIntent.currency !== "usd" ||
    paymentIntent.amount !== Math.round(priced.amount * 100)
  ) {
    try {
      await cancelAuthorization(stripe, paymentIntent.id);
    } catch {
      return NextResponse.json(
        {
          error:
            "The fare changed and the card hold could not be released. Contact support before retrying.",
        },
        { status: 503 },
      );
    }
    return NextResponse.json(
      {
        error: "The fare changed. Review the new total and authorize again.",
        updatedOffer: {
          amount: priced.amount,
          currency: priced.currency,
          bookingToken: priced.bookingToken,
        },
      },
      { status: 409 },
    );
  }

  let bookingDetails;
  try {
    bookingDetails = validateFlightBookingDetails(
      body.travelers,
      body.email,
      body.countryCallingCode,
      body.phoneNumber,
      priced.offer,
    );
  } catch (error) {
    if (error instanceof FlightProviderError) {
      try {
        await cancelAuthorization(stripe, paymentIntent.id);
      } catch {
        return NextResponse.json(
          {
            error:
              "Traveler details were invalid and the card hold could not be released. Contact support.",
          },
          { status: 503 },
        );
      }
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    }
    throw error;
  }

  let summary: ReturnType<typeof getFlightSummary>;
  try {
    summary = getFlightSummary(priced.offer);
  } catch (error) {
    if (error instanceof FlightProviderError) {
      try {
        await cancelAuthorization(stripe, paymentIntent.id);
      } catch {
        return NextResponse.json(
          {
            error:
              "Amadeus returned incomplete flight details and the card hold could not be released. Contact support.",
          },
          { status: 503 },
        );
      }
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    }
    throw error;
  }
  const bookingId = createFlightBookingId();
  const accessToken = createFlightBookingAccessToken(bookingId);
  let insertedId: string | undefined;
  try {
    insertedId = await createPendingFlightBooking({
      id: bookingId,
      paymentIntentId: paymentIntent.id,
      accessToken,
      email: bookingDetails.email,
      airline: summary.airline,
      legs: summary.legs,
      total: priced.amount,
      currency: priced.currency,
    });
  } catch {
    try {
      await cancelAuthorization(stripe, paymentIntent.id);
    } catch {
      return NextResponse.json(
        {
          error:
            "Roamora could not save the booking request, and the card hold could not be released. Contact support.",
        },
        { status: 503 },
      );
    }
    return NextResponse.json(
      {
        error:
          "Roamora could not save the booking request. The card authorization was released; please try again.",
      },
      { status: 503 },
    );
  }
  if (!insertedId) {
    const duplicate = await getFlightBookingByPaymentIntent(paymentIntent.id);
    if (duplicate?.status === "confirmed") {
      return NextResponse.json({
        url: confirmationUrl(request, duplicate.id),
        booking: duplicate,
      });
    }
    return NextResponse.json(
      {
        error:
          "This payment authorization already has a booking request in progress. Contact support before retrying.",
      },
      { status: 409 },
    );
  }

  let providerOrder: unknown;
  try {
    providerOrder = await postAmadeusJson("/v1/booking/flight-orders", {
      data: {
        type: "flight-order",
        flightOffers: [priced.offer],
        travelers: bookingDetails.travelers,
      },
    });
  } catch (error) {
    if (error instanceof FlightProviderError) {
      if (error.status === 422 || error.status === 503) {
        try {
          await cancelAuthorization(stripe, paymentIntent.id);
          await failFlightBooking(bookingId);
        } catch {
          return NextResponse.json(
            {
              error:
                "The provider rejected the flight order, but the card hold could not be released. Contact support before retrying.",
            },
            { status: 503 },
          );
        }
      }
      return NextResponse.json(
        {
          error:
            error.status === 422 || error.status === 503
              ? error.message
              : "The provider response was interrupted. Do not retry this payment; contact support to verify the reservation.",
        },
        { status: error.status === 422 || error.status === 503 ? error.status : 503 },
      );
    }
    throw error;
  }

  if (
    !isRecordValue(providerOrder) ||
    !isRecordValue(providerOrder.data) ||
    typeof providerOrder.data.id !== "string"
  ) {
    return NextResponse.json(
      {
        error:
          "Amadeus received the order but did not return a readable confirmation. Do not retry; contact support with your payment authorization.",
      },
      { status: 502 },
    );
  }
  const associatedRecords = Array.isArray(providerOrder.data.associatedRecords)
    ? providerOrder.data.associatedRecords
    : [];
  const record = associatedRecords.find(
    (value) =>
      isRecordValue(value) &&
      typeof value.reference === "string" &&
      /^[A-Z0-9-]{3,20}$/.test(value.reference),
  );
  const bookingReference =
    isRecordValue(record) && typeof record.reference === "string"
      ? record.reference
      : undefined;

  try {
    await updateFlightBookingProviderOrder(
      bookingId,
      providerOrder.data.id,
      bookingReference,
    );
  } catch {
    return NextResponse.json(
      {
        error:
          "Amadeus confirmed the flight order, but Roamora could not save its confirmation. Do not retry; contact support with provider order " +
          providerOrder.data.id +
          ".",
      },
      { status: 503 },
    );
  }

  let paymentStatus: "captured" | "capture_failed";
  try {
    await stripe.paymentIntents.capture(paymentIntent.id);
    paymentStatus = "captured";
  } catch (error) {
    if (!(error instanceof Stripe.errors.StripeError)) throw error;
    let captured = false;
    try {
      const refreshedIntent = await stripe.paymentIntents.retrieve(
        paymentIntent.id,
      );
      captured = refreshedIntent.status === "succeeded";
    } catch {
      captured = false;
    }
    paymentStatus = captured ? "captured" : "capture_failed";
  }
  try {
    await updateFlightBookingPayment(bookingId, paymentStatus);
  } catch {
    return NextResponse.json(
      {
        url: confirmationUrl(request, bookingId),
        paymentStatus,
        warning:
          "The flight order was confirmed, but payment status synchronization is pending.",
      },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  }

  const booking = await getFlightBookingByPaymentIntent(paymentIntent.id);
  if (!booking) {
    throw new Error("The confirmed flight booking could not be reloaded.");
  }
  return NextResponse.json(
    { url: confirmationUrl(request, booking.id), booking },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
