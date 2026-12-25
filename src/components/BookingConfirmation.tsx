"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Booking } from "../lib/bookingStore";

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00Z`));
}

function formatCurrency(amount: number, currency: Booking["currency"]) {
  const symbols = { USD: "$", EUR: "€", GBP: "£" };
  return `${symbols[currency]}${amount.toFixed(2)}`;
}

export default function BookingConfirmation({
  initialBooking,
}: {
  initialBooking: Booking;
}) {
  const router = useRouter();
  const [booking, setBooking] = useState(initialBooking);
  const [cancelRequested, setCancelRequested] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelError, setCancelError] = useState("");

  async function cancelBooking() {
    setCancelError("");
    setIsCancelling(true);
    try {
      const response = await fetch(`/api/bookings/${booking.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "cancelled" }),
      });
      const result = (await response.json()) as {
        booking?: Booking;
        error?: string;
      };
      if (!response.ok || !result.booking) {
        setCancelError(result.error ?? "Cancellation could not be completed.");
        setIsCancelling(false);
        return;
      }

      setBooking(result.booking);
      setCancelRequested(false);
      setIsCancelling(false);
      router.refresh();
    } catch {
      setCancelError(
        "The cancellation service is unavailable. Please try again.",
      );
      setIsCancelling(false);
    }
  }

  const isCancelled = booking.status === "cancelled";

  return (
    <>
      <header className="site-header">
        <Link className="brand" href="/" aria-label="Roamora home">
          <span className="brand-mark">R</span>
          <span>ROAMORA</span>
        </Link>
        <nav aria-label="Booking navigation">
          <Link href="/">Flights</Link>
          <Link href="/stays">Stays</Link>
          <span>Booking</span>
        </nav>
        <Link className="account-button" href="/account">
          My account
        </Link>
      </header>

      <main className="booking-page">
        <section className={`booking-status ${isCancelled ? "is-cancelled" : ""}`}>
          <span aria-hidden="true">{isCancelled ? "×" : "✓"}</span>
          <p className="eyebrow">
            {isCancelled ? "Booking cancelled" : "Booking confirmed"}
          </p>
          <h1>
            {isCancelled
              ? "Your stay has been cancelled."
              : "You’re all set for your stay."}
          </h1>
          <p>
            {isCancelled
              ? "The cancellation was recorded and your refund details are shown below."
              : "A confirmation has been created for your trip."}
          </p>
        </section>

        <div className="booking-layout">
          <section className="booking-details-card">
            <p className="eyebrow">Stay details</p>
            <h2>{booking.stayName}</h2>
            <p>{booking.stayLocation}</p>
            <div className="booking-detail-grid">
              <div>
                <span>Check-in</span>
                <strong>{formatDate(booking.checkIn)}</strong>
              </div>
              <div>
                <span>Check-out</span>
                <strong>{formatDate(booking.checkOut)}</strong>
              </div>
              <div>
                <span>Guests</span>
                <strong>{booking.guests}</strong>
              </div>
              <div>
                <span>Length</span>
                <strong>{booking.nights} nights</strong>
              </div>
            </div>

            <div className="booking-reference">
              <span>Booking reference</span>
              <strong>{booking.id}</strong>
            </div>

            <div className="booking-payment-summary">
              <div>
                <span>Payment status</span>
                <strong>{booking.paymentStatus}</strong>
              </div>
              <div>
                <span>Total paid</span>
                <strong>
                  {formatCurrency(booking.total, booking.currency)}
                </strong>
              </div>
              {isCancelled && (
                <div>
                  <span>Refund amount</span>
                  <strong>
                    {formatCurrency(
                      booking.refundAmount ?? 0,
                      booking.currency,
                    )}
                  </strong>
                </div>
              )}
            </div>
          </section>

          <aside className="booking-actions-card">
            <h2>Manage this booking</h2>
            {!isCancelled && (
              <>
                <p>
                  Cancellation eligibility and refund amounts are calculated
                  from the stay’s policy.
                </p>
                {!cancelRequested ? (
                  <button
                    className="cancel-button"
                    type="button"
                    onClick={() => setCancelRequested(true)}
                  >
                    Cancel booking
                  </button>
                ) : (
                  <div className="cancel-confirmation">
                    <strong>Cancel this booking?</strong>
                    <p>This action records the cancellation immediately.</p>
                    <button
                      type="button"
                      disabled={isCancelling}
                      onClick={cancelBooking}
                    >
                      {isCancelling ? "Cancelling..." : "Confirm cancellation"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setCancelRequested(false)}
                    >
                      Keep booking
                    </button>
                  </div>
                )}
              </>
            )}
            {isCancelled && (
              <p className="cancelled-note">
                This booking is cancelled. Refund processing details are
                included in the payment summary.
              </p>
            )}
            {cancelError && <p className="checkout-error">{cancelError}</p>}
            <Link href={`/stays/${booking.staySlug}`}>View property</Link>
          </aside>
        </div>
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
