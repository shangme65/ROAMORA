"use client";

import {
  Elements,
  PaymentElement,
  useElements,
  useStripe,
} from "@stripe/react-stripe-js";
import { loadStripe } from "@stripe/stripe-js";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { Stay } from "../data/stays";
import {
  calculateStayPrice,
  stayCurrencyRates,
} from "../lib/stayPricing";
import type { StayCurrency } from "../lib/stayPricing";

const stripePublishableKey =
  process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim();
const stripePromise = stripePublishableKey
  ? loadStripe(stripePublishableKey)
  : null;

const currencies: Record<StayCurrency, { symbol: string; name: string }> = {
  USD: { symbol: "$", name: "US Dollar" },
  EUR: { symbol: "€", name: "Euro" },
  GBP: { symbol: "£", name: "British Pound" },
};

type StripeStayPaymentProps = {
  paymentIntentId: string;
  paymentConfirmed: boolean;
  returnUrl: string;
  isSubmitting: boolean;
  onPaymentConfirmed: (paymentIntentId: string) => void;
  onComplete: (paymentIntentId: string) => Promise<void>;
};

function StripeStayPayment({
  paymentIntentId,
  paymentConfirmed,
  returnUrl,
  isSubmitting,
  onPaymentConfirmed,
  onComplete,
}: StripeStayPaymentProps) {
  const stripe = useStripe();
  const elements = useElements();
  const [isConfirming, setIsConfirming] = useState(false);
  const [error, setError] = useState("");

  async function confirmPayment() {
    setError("");
    if (paymentConfirmed) {
      await onComplete(paymentIntentId);
      return;
    }
    if (!stripe || !elements) {
      setError("Secure payment is still loading. Please try again.");
      return;
    }

    setIsConfirming(true);
    try {
      const { error: paymentError, paymentIntent } =
        await stripe.confirmPayment({
          elements,
          confirmParams: { return_url: returnUrl },
          redirect: "if_required",
        });
      if (paymentError) {
        setError(paymentError.message ?? "Your payment could not be confirmed.");
        return;
      }
      if (paymentIntent?.status === "succeeded") {
        onPaymentConfirmed(paymentIntent.id);
        await onComplete(paymentIntent.id);
        return;
      }
      if (paymentIntent?.status === "processing") {
        setError(
          "Your payment is processing. Keep this page open while we confirm your booking.",
        );
        return;
      }
      setError(
        "Your payment is not complete. Follow any instructions from your bank and try again.",
      );
    } catch {
      setError("Secure payment is unavailable. Please try again.");
    } finally {
      setIsConfirming(false);
    }
  }

  return (
    <>
      <PaymentElement options={{ layout: "tabs" }} />
      {error && <p className="checkout-error" role="alert">{error}</p>}
      <button
        className="pay-button"
        type="button"
        disabled={!stripe || !elements || isSubmitting || isConfirming}
        onClick={() => void confirmPayment()}
      >
        {isConfirming || isSubmitting
          ? "Confirming payment..."
          : paymentConfirmed
            ? "Retry booking confirmation"
            : "Pay and confirm booking"}
      </button>
    </>
  );
}

type CheckoutProps = {
  stay: Stay;
  checkIn: string;
  checkOut: string;
  initialNightlyRates: number[];
  guests: number;
  rooms: number;
  holdId?: string;
};

export default function Checkout({
  stay,
  checkIn,
  checkOut,
  initialNightlyRates,
  guests,
  rooms,
  holdId,
}: CheckoutProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [currency, setCurrency] = useState<StayCurrency>("USD");
  const [voucher, setVoucher] = useState("");
  const [voucherApplied, setVoucherApplied] = useState(false);
  const [voucherError, setVoucherError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [paymentReturnUrl, setPaymentReturnUrl] = useState("");
  const [paymentIntentId, setPaymentIntentId] = useState("");
  const [paymentConfirmed, setPaymentConfirmed] = useState(false);
  const [nightlyRates, setNightlyRates] = useState(initialNightlyRates);
  const requestId = useRef<string | null>(
    searchParams.get("paymentRequestId"),
  );
  const returnIntentHandled = useRef("");
  const returnedPaymentIntent = searchParams.get("payment_intent");
  const returnStatus = searchParams.get("redirect_status");
  const nights = Math.max(
    1,
    Math.round(
      (new Date(`${checkOut}T00:00:00Z`).getTime() -
        new Date(`${checkIn}T00:00:00Z`).getTime()) /
        86_400_000,
    ),
  );
  const price = calculateStayPrice({
    stay,
    nights,
    rooms,
    currency,
    voucher: voucherApplied ? voucher : undefined,
    nightlyRates:
      nightlyRates.length === nights ? nightlyRates : undefined,
  });
  const selectedCurrency = currencies[currency];
  const convertedTotal = price.total;

  function applyVoucher() {
    if (voucher.trim().toUpperCase() === "ROAMORA10") {
      setVoucherApplied(true);
      setVoucherError("");
      return;
    }
    setVoucherApplied(false);
    setVoucherError("This voucher is not valid. Try ROAMORA10.");
  }

  async function completeBooking(intentId: string) {
    setError("");
    setNotice("");
    setIsSubmitting(true);
    try {
      const response = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentIntentId: intentId }),
      });
      const result = (await response.json()) as {
        booking?: { id: string };
        url?: string;
        pending?: boolean;
        message?: string;
        error?: string;
      };
      if (response.status === 202 && result.pending) {
        setNotice(
          result.message ?? "Payment is processing. Your booking will update shortly.",
        );
        return;
      }
      if (!response.ok || !result.booking || !result.url) {
        setError(result.error ?? "The paid booking could not be confirmed.");
        return;
      }
      router.push(result.url);
    } catch {
      setError("Booking confirmation is unavailable. Retry confirmation; do not pay again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleContinue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (!stripePublishableKey) {
      setError(
        "Stripe checkout is not configured. Add NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY to .env.",
      );
      return;
    }
    if (!holdId) {
      setError("Your room hold is missing. Return to the stay page and try again.");
      return;
    }
    if (!requestId.current) requestId.current = crypto.randomUUID();
    setIsSubmitting(true);

    const formData = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/stays/payments/intent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestId: requestId.current,
          staySlug: stay.slug,
          firstName: String(formData.get("firstName") ?? ""),
          lastName: String(formData.get("lastName") ?? ""),
          email: String(formData.get("email") ?? ""),
          phone: String(formData.get("phone") ?? ""),
          checkIn,
          checkOut,
          guests,
          rooms,
          currency,
          paymentMethod: "card",
          voucher: voucherApplied ? voucher : "",
          holdId,
        }),
      });
      const result = (await response.json()) as {
        clientSecret?: string;
        paymentIntentId?: string;
        bookingId?: string;
        nightlyRates?: number[];
        error?: string;
      };

      if (result.bookingId) {
        router.push(`/bookings/${result.bookingId}`);
        return;
      }
      if (
        !response.ok ||
        !result.clientSecret ||
        !result.paymentIntentId
      ) {
        setError(result.error ?? "Secure checkout could not be started.");
        return;
      }
      setClientSecret(result.clientSecret);
      setPaymentIntentId(result.paymentIntentId);
      if (Array.isArray(result.nightlyRates)) {
        setNightlyRates(result.nightlyRates);
      }
      const returnUrl = new URL(window.location.href);
      returnUrl.searchParams.set("paymentRequestId", requestId.current);
      setPaymentReturnUrl(returnUrl.toString());
      setNotice(
        "Your room is held while you complete secure payment. Supported wallets depend on your device and region.",
      );
    } catch {
      setError("Secure checkout is unavailable. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  useEffect(() => {
    if (
      returnStatus !== "succeeded" ||
      !returnedPaymentIntent ||
      returnIntentHandled.current === returnedPaymentIntent
    ) {
      if (returnStatus && returnStatus !== "succeeded") {
        setError("Your payment was not completed. Review the details and try again.");
      }
      return;
    }
    returnIntentHandled.current = returnedPaymentIntent;
    setPaymentIntentId(returnedPaymentIntent);
    setPaymentConfirmed(true);
    void completeBooking(returnedPaymentIntent);
  }, [returnStatus, returnedPaymentIntent]);

  function formatAmount(amount: number) {
    return `${selectedCurrency.symbol}${amount.toFixed(2)}`;
  }

  return (
    <>
      <header className="site-header">
        <Link className="brand" href="/" aria-label="Roamora home">
          <span className="brand-mark">R</span>
          <span>ROAMORA</span>
        </Link>
        <nav aria-label="Checkout navigation">
          <span>1. Details</span>
          <span className="checkout-step-active">2. Payment</span>
          <span>3. Confirmation</span>
        </nav>
        <Link className="account-button" href="/account">
          My account
        </Link>
      </header>

      <main className="checkout-page">
        <div className="checkout-heading">
          <p className="eyebrow">Complete your booking</p>
          <h1>Review and pay</h1>
          <p>
            Availability and price are validated before a payment request is
            submitted.
          </p>
        </div>

          <form className="checkout-layout" onSubmit={handleContinue}>
            <div className="checkout-main">
              <section className="checkout-section">
                <div className="checkout-section-title">
                  <span>1</span>
                  <div>
                    <h2>Traveler details</h2>
                    <p>Use the name shown on your travel identification.</p>
                  </div>
                </div>
                <div className="checkout-fields">
                  <label>
                    <span>First name</span>
                    <input
                      name="firstName"
                      autoComplete="given-name"
                      disabled={Boolean(clientSecret)}
                      required
                    />
                  </label>
                  <label>
                    <span>Last name</span>
                    <input
                      name="lastName"
                      autoComplete="family-name"
                      disabled={Boolean(clientSecret)}
                      required
                    />
                  </label>
                  <label>
                    <span>Email address</span>
                    <input
                      name="email"
                      type="email"
                      autoComplete="email"
                      disabled={Boolean(clientSecret)}
                      required
                    />
                  </label>
                  <label>
                    <span>Phone number</span>
                    <input
                      name="phone"
                      type="tel"
                      autoComplete="tel"
                      disabled={Boolean(clientSecret)}
                      required
                    />
                  </label>
                </div>
              </section>

              {clientSecret && stripePromise && (
                <section className="checkout-section">
                  <div className="checkout-section-title">
                    <span>2</span>
                    <div>
                      <h2>Secure payment</h2>
                      <p>Secure payment methods available for this currency are provided by Stripe.</p>
                    </div>
                  </div>
                  <Elements
                    key={clientSecret}
                    stripe={stripePromise}
                    options={{ clientSecret }}
                  >
                    <StripeStayPayment
                      paymentIntentId={paymentIntentId}
                      paymentConfirmed={paymentConfirmed}
                      returnUrl={paymentReturnUrl}
                      isSubmitting={isSubmitting}
                      onPaymentConfirmed={(intentId) => {
                        setPaymentIntentId(intentId);
                        setPaymentConfirmed(true);
                      }}
                      onComplete={completeBooking}
                    />
                  </Elements>
                </section>
              )}

              {error && <p className="checkout-error" role="alert">{error}</p>}
              {notice && <p className="checkout-notice" role="status">{notice}</p>}
              {paymentConfirmed && !clientSecret && paymentIntentId ? (
                <button
                  className="pay-button"
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => void completeBooking(paymentIntentId)}
                >
                  {isSubmitting
                    ? "Confirming booking..."
                    : "Retry booking confirmation"}
                </button>
              ) : !clientSecret ? (
                <button
                  className="pay-button"
                  type="submit"
                  disabled={isSubmitting || !stripePublishableKey}
                >
                  {isSubmitting
                    ? "Preparing secure payment..."
                    : `Continue to payment · ${formatAmount(convertedTotal)}`}
                </button>
              ) : null}
              <p className="payment-disclaimer">
                Card and supported digital-wallet payments are processed by
                Stripe. Roamora never receives or stores card numbers or
                security codes.
              </p>
            </div>

            <aside className="checkout-summary">
              <div
                className="checkout-property-photo"
                style={{ backgroundColor: stay.color }}
              >
                <span>{stay.type}</span>
              </div>
              <p className="checkout-location">{stay.location}</p>
              <h2>{stay.name}</h2>
              <p>
                {nights} night{nights === 1 ? "" : "s"} · {guests} guest
                {guests === 1 ? "" : "s"} · {rooms} room
                {rooms === 1 ? "" : "s"}
              </p>

              <label className="currency-field">
                <span>Currency</span>
                <select
                  value={currency}
                  disabled={Boolean(clientSecret)}
                  onChange={(event) =>
                    setCurrency(event.target.value as StayCurrency)
                  }
                >
                  {Object.entries(currencies).map(([code, details]) => (
                    <option value={code} key={code}>
                      {code} — {details.name}
                    </option>
                  ))}
                </select>
              </label>

              <div className="exchange-note">
                1 USD = {stayCurrencyRates[currency].toFixed(2)} {currency}
              </div>

              <div className="voucher-form">
                <label>
                  <span>Voucher or discount code</span>
                  <input
                    value={voucher}
                    disabled={Boolean(clientSecret)}
                    onChange={(event) => setVoucher(event.target.value)}
                    placeholder="Enter code"
                  />
                </label>
                <button
                  type="button"
                  onClick={applyVoucher}
                  disabled={Boolean(clientSecret)}
                >
                  Apply
                </button>
              </div>
              {voucherError && (
                <p className="voucher-error">{voucherError}</p>
              )}
              {voucherApplied && (
                <p className="voucher-success">ROAMORA10 applied — 10% off</p>
              )}

              <div className="checkout-price-list">
                <div>
                  <span>
                    Accommodation · {nights} night{nights === 1 ? "" : "s"} ·{" "}
                    {rooms} room{rooms === 1 ? "" : "s"}
                  </span>
                  <strong>
                    {formatAmount(price.subtotal * stayCurrencyRates[currency])}
                  </strong>
                </div>
                <div>
                  <span>Cleaning fee</span>
                  <strong>
                    {formatAmount(price.cleaningFee * stayCurrencyRates[currency])}
                  </strong>
                </div>
                <div>
                  <span>Taxes and mandatory charges</span>
                  <strong>
                    {formatAmount(price.taxes * stayCurrencyRates[currency])}
                  </strong>
                </div>
                {voucherApplied && (
                  <div className="discount-row">
                    <span>Voucher discount</span>
                    <strong>
                      −{formatAmount(price.discount * stayCurrencyRates[currency])}
                    </strong>
                  </div>
                )}
                <div className="checkout-total">
                  <span>Total</span>
                  <strong>{formatAmount(convertedTotal)}</strong>
                </div>
              </div>

              <div className="checkout-policy">
                <strong>Cancellation policy</strong>
                <p>{stay.cancellationPolicy}</p>
              </div>
            </aside>
          </form>
      </main>

      <footer>
        <Link className="brand footer-brand" href="/">
          <span className="brand-mark">R</span>
          <span>ROAMORA</span>
        </Link>
        <p>Travel well. Travel with confidence.</p>
        <p>© 2026 Roamora</p>
      </footer>
    </>
  );
}
