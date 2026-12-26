"use client";

import {
  Elements,
  PaymentElement,
  useElements,
  useStripe,
} from "@stripe/react-stripe-js";
import { loadStripe } from "@stripe/stripe-js";
import { FormEvent, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { FlightOffer } from "../types/flights";

const stripePublishableKey =
  process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim();
const stripePromise = stripePublishableKey
  ? loadStripe(stripePublishableKey)
  : null;

type FlightTravelerForm = {
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  gender: "MALE" | "FEMALE" | "UNSPECIFIED" | "UNDISCLOSED";
};

type UpdatedOffer = {
  amount: number;
  currency: string;
  bookingToken: string;
};

type FlightBookingCheckoutProps = {
  offer: FlightOffer;
  travelerCount: number;
  onClose: () => void;
  onOfferUpdated: (offer: FlightOffer) => void;
};

type StripePaymentButtonProps = {
  isSubmitting: boolean;
  hasAuthorizedPayment: boolean;
  onAuthorize: (stripe: NonNullable<ReturnType<typeof useStripe>>, elements: NonNullable<ReturnType<typeof useElements>>) => Promise<void>;
};

function StripePaymentButton({
  isSubmitting,
  hasAuthorizedPayment,
  onAuthorize,
}: StripePaymentButtonProps) {
  const stripe = useStripe();
  const elements = useElements();

  return (
    <>
      <PaymentElement options={{ layout: "tabs" }} />
      <button
        className="pay-button"
        type="button"
        disabled={!stripe || !elements || isSubmitting}
        onClick={() => {
          if (stripe && elements) void onAuthorize(stripe, elements);
        }}
      >
        {isSubmitting
          ? "Confirming flight..."
          : hasAuthorizedPayment
            ? "Retry booking confirmation"
            : "Authorize payment and book"}
      </button>
    </>
  );
}

export default function FlightBookingCheckout({
  offer,
  travelerCount,
  onClose,
  onOfferUpdated,
}: FlightBookingCheckoutProps) {
  const router = useRouter();
  const [travelers, setTravelers] = useState<FlightTravelerForm[]>(
    Array.from({ length: travelerCount }, () => ({
      firstName: "",
      lastName: "",
      dateOfBirth: "",
      gender: "UNSPECIFIED",
    })),
  );
  const [email, setEmail] = useState("");
  const [countryCallingCode, setCountryCallingCode] = useState("1");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [acknowledgedTicketing, setAcknowledgedTicketing] = useState(false);
  const [bookingToken, setBookingToken] = useState(offer.bookingToken);
  const [clientSecret, setClientSecret] = useState("");
  const [paymentIntentId, setPaymentIntentId] = useState("");
  const [authorizedPaymentIntentId, setAuthorizedPaymentIntentId] =
    useState("");
  const intentRequestId = useRef<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  function updateTraveler(
    index: number,
    changes: Partial<FlightTravelerForm>,
  ) {
    setTravelers((current) =>
      current.map((traveler, travelerIndex) =>
        travelerIndex === index ? { ...traveler, ...changes } : traveler,
      ),
    );
  }

  function updateOffer(updated: UpdatedOffer) {
    const nextOffer = {
      ...offer,
      price: updated.amount,
      currency: updated.currency,
      bookingToken: updated.bookingToken,
    };
    setBookingToken(updated.bookingToken);
    onOfferUpdated(nextOffer);
  }

  async function handleContinue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (!acknowledgedTicketing) {
      setError("Confirm that you understand the payment and ticketing terms.");
      return;
    }
    if (offer.currency !== "USD") {
      setError("Secure flight checkout currently supports USD fares only.");
      return;
    }
    if (!stripePublishableKey) {
      setError(
        "Stripe checkout is not configured. Add NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY to .env.",
      );
      return;
    }
    if (!intentRequestId.current) {
      intentRequestId.current = crypto.randomUUID();
    }
    setIsSubmitting(true);
    try {
      const response = await fetch("/api/flights/payments/intent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          offerToken: bookingToken,
          acceptedAmount: offer.price,
          currency: offer.currency,
          requestId: intentRequestId.current,
          travelers,
          email,
          countryCallingCode,
          phoneNumber,
        }),
      });
      const result = (await response.json()) as {
        clientSecret?: string;
        paymentIntentId?: string;
        bookingToken?: string;
        error?: string;
        updatedOffer?: UpdatedOffer;
      };
      if (result.updatedOffer) {
        updateOffer(result.updatedOffer);
        setClientSecret("");
        setPaymentIntentId("");
        setAuthorizedPaymentIntentId("");
        intentRequestId.current = null;
        setNotice("The fare changed. Review the updated total and continue.");
        return;
      }
      if (!response.ok || !result.clientSecret || !result.paymentIntentId) {
        setError(result.error ?? "Secure checkout could not be started.");
        return;
      }
      if (result.bookingToken) setBookingToken(result.bookingToken);
      intentRequestId.current = null;
      setClientSecret(result.clientSecret);
      setPaymentIntentId(result.paymentIntentId);
    } catch {
      setError("Secure checkout is unavailable. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function completeBooking(intentId: string) {
    const response = await fetch("/api/flights/book", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        paymentIntentId: intentId,
        offerToken: bookingToken,
        travelers,
        email,
        countryCallingCode,
        phoneNumber,
      }),
    });
    const result = (await response.json()) as {
      url?: string;
      error?: string;
      updatedOffer?: UpdatedOffer;
    };
    if (result.updatedOffer) {
      updateOffer(result.updatedOffer);
      setClientSecret("");
      setPaymentIntentId("");
      setAuthorizedPaymentIntentId("");
      setNotice(
        "The fare changed after authorization. The card hold was released; review the new total to continue.",
      );
      return;
    }
    if (!response.ok || !result.url) {
      setError(
        result.error ??
          "We could not confirm the flight. Do not submit another payment; contact support if your card shows a pending hold.",
      );
      return;
    }
    router.push(result.url);
  }

  async function handleAuthorize(
    stripe: NonNullable<ReturnType<typeof useStripe>>,
    elements: NonNullable<ReturnType<typeof useElements>>,
  ) {
    setError("");
    setNotice("");
    setIsSubmitting(true);
    try {
      if (authorizedPaymentIntentId) {
        await completeBooking(authorizedPaymentIntentId);
        return;
      }
      const { error: paymentError, paymentIntent } =
        await stripe.confirmPayment({
          elements,
          redirect: "if_required",
          confirmParams: { return_url: window.location.href },
        });
      if (paymentError) {
        setError(paymentError.message ?? "Your payment could not be authorized.");
        return;
      }
      if (
        !paymentIntent ||
        (paymentIntent.status !== "requires_capture" &&
          paymentIntent.status !== "succeeded")
      ) {
        setError(
          "Your payment authorization is not complete. Please follow any instructions from your bank.",
        );
        return;
      }
      const intentId = paymentIntent.id || paymentIntentId;
      setAuthorizedPaymentIntentId(intentId);
      await completeBooking(intentId);
    } catch {
      setError(
        "We could not confirm the booking response. Use the retry button before starting another payment.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section className="flight-booking-checkout" aria-labelledby="flight-booking-title">
      <div className="flight-booking-heading">
        <div>
          <p className="eyebrow">Secure flight checkout</p>
          <h2 id="flight-booking-title">Traveler details</h2>
          <p>
            {offer.airline} · {travelerCount} adult
            {travelerCount === 1 ? "" : "s"} ·{" "}
            {new Intl.NumberFormat("en-US", {
              style: "currency",
              currency: offer.currency,
            }).format(offer.price)}
          </p>
        </div>
        <button type="button" className="flight-checkout-close" onClick={onClose}>
          Close
        </button>
      </div>

      <form onSubmit={handleContinue}>
        <div className="flight-travelers">
          {travelers.map((traveler, index) => (
            <fieldset className="flight-traveler" key={index}>
              <legend>Adult traveler {index + 1}</legend>
              <div className="flight-traveler-fields">
                <label>
                  <span>First name</span>
                  <input
                    autoComplete="given-name"
                    maxLength={60}
                    required
                    value={traveler.firstName}
                    onChange={(event) =>
                      updateTraveler(index, { firstName: event.target.value })
                    }
                  />
                </label>
                <label>
                  <span>Last name</span>
                  <input
                    autoComplete="family-name"
                    maxLength={60}
                    required
                    value={traveler.lastName}
                    onChange={(event) =>
                      updateTraveler(index, { lastName: event.target.value })
                    }
                  />
                </label>
                <label>
                  <span>Date of birth</span>
                  <input
                    type="date"
                    required
                    value={traveler.dateOfBirth}
                    onChange={(event) =>
                      updateTraveler(index, {
                        dateOfBirth: event.target.value,
                      })
                    }
                  />
                </label>
                <label>
                  <span>Gender on travel document</span>
                  <select
                    value={traveler.gender}
                    onChange={(event) =>
                      updateTraveler(index, {
                        gender: event.target.value as FlightTravelerForm["gender"],
                      })
                    }
                  >
                    <option value="UNSPECIFIED">Unspecified</option>
                    <option value="FEMALE">Female</option>
                    <option value="MALE">Male</option>
                    <option value="UNDISCLOSED">Undisclosed</option>
                  </select>
                </label>
              </div>
            </fieldset>
          ))}
        </div>

        <div className="flight-contact-fields">
          <label>
            <span>Booking email</span>
            <input
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          <label>
            <span>Country calling code</span>
            <input
              inputMode="numeric"
              maxLength={3}
              required
              value={countryCallingCode}
              onChange={(event) => setCountryCallingCode(event.target.value)}
            />
          </label>
          <label>
            <span>Phone number</span>
            <input
              type="tel"
              autoComplete="tel-national"
              required
              value={phoneNumber}
              onChange={(event) => setPhoneNumber(event.target.value)}
            />
          </label>
        </div>

        <p className="flight-checkout-disclaimer">
          Adult travelers only (age 12 or older on departure). Stripe securely
          authorizes your card first; Roamora captures payment only after
          Amadeus accepts the flight order. Airline ticket issuance and any
          additional ticketing requirements depend on your Amadeus production
          and consolidator arrangements.
        </p>
        <label className="flight-ticketing-acknowledgement">
          <input
            type="checkbox"
            checked={acknowledgedTicketing}
            onChange={(event) =>
              setAcknowledgedTicketing(event.target.checked)
            }
          />
          I understand that the provider order and payment do not by themselves
          guarantee ticket issuance.
        </label>

        {clientSecret ? stripePublishableKey && stripePromise ? (
          <Elements
            stripe={stripePromise}
            options={{ clientSecret, appearance: { theme: "stripe" } }}
          >
            <div className="flight-payment-element">
              <StripePaymentButton
                isSubmitting={isSubmitting}
                hasAuthorizedPayment={Boolean(authorizedPaymentIntentId)}
                onAuthorize={handleAuthorize}
              />
            </div>
          </Elements>
        ) : (
          <p className="checkout-error" role="alert">
            Stripe checkout needs NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY.
          </p>
        ) : (
          <button
            className="pay-button"
            type="submit"
            disabled={isSubmitting}
          >
            {isSubmitting
              ? "Preparing secure checkout..."
              : `Continue to payment — ${new Intl.NumberFormat("en-US", {
                  style: "currency",
                  currency: offer.currency,
                }).format(offer.price)}`}
          </button>
        )}
      </form>
      {error && (
        <p className="checkout-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="flight-action-message" role="status">
          {notice}
        </p>
      )}
    </section>
  );
}
