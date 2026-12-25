"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useMemo, useState } from "react";
import { Stay } from "../data/stays";

type PaymentMethod = "card" | "wallet";
type CurrencyCode = "USD" | "EUR" | "GBP";

const currencies: Record<
  CurrencyCode,
  { symbol: string; rate: number; name: string }
> = {
  USD: { symbol: "$", rate: 1, name: "US Dollar" },
  EUR: { symbol: "€", rate: 0.92, name: "Euro" },
  GBP: { symbol: "£", rate: 0.79, name: "British Pound" },
};

type CheckoutProps = {
  stay: Stay;
  checkIn: string;
  checkOut: string;
  guests: number;
};

export default function Checkout({
  stay,
  checkIn,
  checkOut,
  guests,
}: CheckoutProps) {
  const router = useRouter();
  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethod>("card");
  const [currency, setCurrency] = useState<CurrencyCode>("USD");
  const [voucher, setVoucher] = useState("");
  const [voucherApplied, setVoucherApplied] = useState(false);
  const [voucherError, setVoucherError] = useState("");
  const [installments, setInstallments] = useState(false);
  const [splitPayment, setSplitPayment] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");

  const nights = Math.max(
    1,
    Math.round(
      (new Date(`${checkOut}T00:00:00Z`).getTime() -
        new Date(`${checkIn}T00:00:00Z`).getTime()) /
        86_400_000,
    ),
  );
  const subtotal = stay.price * nights;
  const cleaningFee = stay.cleaningFee;
  const taxes = Math.round(subtotal * stay.taxRate);
  const voucherDiscount = voucherApplied ? Math.round(subtotal * 0.1) : 0;
  const totalUsd = subtotal + cleaningFee + taxes - voucherDiscount;
  const selectedCurrency = currencies[currency];
  const convertedTotal = totalUsd * selectedCurrency.rate;

  const paymentSchedule = useMemo(
    () =>
      installments
        ? [
            { label: "Today", amount: convertedTotal / 3 },
            { label: "In 30 days", amount: convertedTotal / 3 },
            { label: "In 60 days", amount: convertedTotal / 3 },
          ]
        : [],
    [convertedTotal, installments],
  );

  function applyVoucher() {
    if (voucher.trim().toUpperCase() === "ROAMORA10") {
      setVoucherApplied(true);
      setVoucherError("");
      return;
    }
    setVoucherApplied(false);
    setVoucherError("This voucher is not valid. Try ROAMORA10.");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);

    const form = event.currentTarget;
    const cardNumber = (
      form.elements.namedItem("cardNumber") as HTMLInputElement | null
    )?.value.replace(/\s/g, "");
    const expiry = (
      form.elements.namedItem("expiry") as HTMLInputElement | null
    )?.value;

    if (
      paymentMethod === "card" &&
      (cardNumber?.length !== 16 || !/^\d{2}\/\d{2}$/.test(expiry ?? ""))
    ) {
      setError("Enter a valid 16-digit card number and MM/YY expiry.");
      setIsSubmitting(false);
      return;
    }

    const formData = new FormData(form);
    try {
      const response = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          staySlug: stay.slug,
          firstName: String(formData.get("firstName") ?? ""),
          lastName: String(formData.get("lastName") ?? ""),
          email: String(formData.get("email") ?? ""),
          phone: String(formData.get("phone") ?? ""),
          checkIn,
          checkOut,
          guests,
          rooms: 1,
          currency,
          paymentMethod,
          voucher: voucherApplied ? voucher : "",
          installments,
          splitPayment,
        }),
      });
      const result = (await response.json()) as {
        booking?: { id: string };
        error?: string;
      };

      if (!response.ok || !result.booking) {
        setError(result.error ?? "The booking could not be created.");
        setIsSubmitting(false);
        return;
      }

      router.push(`/bookings/${result.booking.id}`);
    } catch {
      setError(
        "The booking service is unavailable. Please try again.",
      );
      setIsSubmitting(false);
    }
  }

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

          <form className="checkout-layout" onSubmit={handleSubmit}>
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
                    <input name="firstName" autoComplete="given-name" required />
                  </label>
                  <label>
                    <span>Last name</span>
                    <input name="lastName" autoComplete="family-name" required />
                  </label>
                  <label>
                    <span>Email address</span>
                    <input
                      name="email"
                      type="email"
                      autoComplete="email"
                      required
                    />
                  </label>
                  <label>
                    <span>Phone number</span>
                    <input
                      name="phone"
                      type="tel"
                      autoComplete="tel"
                      required
                    />
                  </label>
                </div>
              </section>

              <section className="checkout-section">
                <div className="checkout-section-title">
                  <span>2</span>
                  <div>
                    <h2>Payment method</h2>
                    <p>
                      Card details are not stored by this demonstration.
                    </p>
                  </div>
                </div>
                <div className="payment-methods">
                  <button
                    className={paymentMethod === "card" ? "is-active" : ""}
                    type="button"
                    onClick={() => setPaymentMethod("card")}
                  >
                    <span>💳</span>
                    Credit or debit card
                  </button>
                  <button
                    className={paymentMethod === "wallet" ? "is-active" : ""}
                    type="button"
                    onClick={() => setPaymentMethod("wallet")}
                  >
                    <span>◉</span>
                    Digital wallet
                  </button>
                </div>

                {paymentMethod === "card" ? (
                  <div className="checkout-fields card-fields">
                    <label className="full-field">
                      <span>Card number</span>
                      <input
                        name="cardNumber"
                        inputMode="numeric"
                        autoComplete="cc-number"
                        placeholder="1234 5678 9012 3456"
                        maxLength={19}
                        required
                      />
                    </label>
                    <label>
                      <span>Expiry</span>
                      <input
                        name="expiry"
                        inputMode="numeric"
                        autoComplete="cc-exp"
                        placeholder="MM/YY"
                        maxLength={5}
                        required
                      />
                    </label>
                    <label>
                      <span>Security code</span>
                      <input
                        name="securityCode"
                        inputMode="numeric"
                        autoComplete="cc-csc"
                        placeholder="CVC"
                        maxLength={4}
                        required
                      />
                    </label>
                    <label className="full-field">
                      <span>Name on card</span>
                      <input
                        name="cardName"
                        autoComplete="cc-name"
                        required
                      />
                    </label>
                  </div>
                ) : (
                  <div className="wallet-panel">
                    <strong>Wallet authorization</strong>
                    <p>
                      In production, this launches your selected wallet provider
                      and receives a one-time payment token.
                    </p>
                  </div>
                )}
              </section>

              <section className="checkout-section">
                <div className="checkout-section-title">
                  <span>3</span>
                  <div>
                    <h2>Payment options</h2>
                    <p>Choose a suitable way to complete your payment.</p>
                  </div>
                </div>
                <label className="option-checkbox">
                  <input
                    type="checkbox"
                    checked={installments}
                    onChange={(event) =>
                      setInstallments(event.target.checked)
                    }
                  />
                  <span>
                    <strong>Pay in 3 installments</strong>
                    <small>Availability depends on your payment provider.</small>
                  </span>
                </label>
                <label className="option-checkbox">
                  <input
                    type="checkbox"
                    checked={splitPayment}
                    onChange={(event) =>
                      setSplitPayment(event.target.checked)
                    }
                  />
                  <span>
                    <strong>Split payment with a travel companion</strong>
                    <small>Send a secure payment invitation after booking.</small>
                  </span>
                </label>
              </section>

              {error && <p className="checkout-error">{error}</p>}
              <button
                className="pay-button"
                type="submit"
                disabled={isSubmitting}
              >
                {isSubmitting
                  ? "Validating payment..."
                  : `Pay ${formatAmount(convertedTotal)}`}
              </button>
              <p className="payment-disclaimer">
                Production payments require a PCI-compliant provider and
                server-side fraud checks. This interface does not transmit or
                store real card details.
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
                {guests === 1 ? "" : "s"} · 1 room
              </p>

              <label className="currency-field">
                <span>Currency</span>
                <select
                  value={currency}
                  onChange={(event) =>
                    setCurrency(event.target.value as CurrencyCode)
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
                1 USD = {selectedCurrency.rate.toFixed(2)} {currency}
              </div>

              <div className="voucher-form">
                <label>
                  <span>Voucher or discount code</span>
                  <input
                    value={voucher}
                    onChange={(event) => setVoucher(event.target.value)}
                    placeholder="Enter code"
                  />
                </label>
                <button type="button" onClick={applyVoucher}>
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
                  <span>${stay.price} × {nights} nights</span>
                  <strong>{formatAmount(subtotal * selectedCurrency.rate)}</strong>
                </div>
                <div>
                  <span>Cleaning fee</span>
                  <strong>
                    {formatAmount(cleaningFee * selectedCurrency.rate)}
                  </strong>
                </div>
                <div>
                  <span>Taxes and mandatory charges</span>
                  <strong>{formatAmount(taxes * selectedCurrency.rate)}</strong>
                </div>
                {voucherApplied && (
                  <div className="discount-row">
                    <span>Voucher discount</span>
                    <strong>
                      −{formatAmount(voucherDiscount * selectedCurrency.rate)}
                    </strong>
                  </div>
                )}
                <div className="checkout-total">
                  <span>Total</span>
                  <strong>{formatAmount(convertedTotal)}</strong>
                </div>
              </div>

              {installments && (
                <div className="installment-plan">
                  <strong>Installment plan</strong>
                  {paymentSchedule.map((payment) => (
                    <div key={payment.label}>
                      <span>{payment.label}</span>
                      <span>{formatAmount(payment.amount)}</span>
                    </div>
                  ))}
                </div>
              )}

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
