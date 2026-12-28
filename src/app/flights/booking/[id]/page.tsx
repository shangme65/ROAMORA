import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFlightBooking } from "../../../../lib/flightBookingStore";
import FlightCancellationPanel from "../../../../components/FlightCancellationPanel";

type FlightBookingPageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ access?: string }>;
};

export const metadata: Metadata = {
  title: "Flight confirmation | Roamora",
  description: "View your Roamora flight reservation confirmation.",
  robots: { index: false, follow: false },
};

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export default async function FlightBookingPage({
  params,
  searchParams,
}: FlightBookingPageProps) {
  const [{ id }, { access }] = await Promise.all([params, searchParams]);
  const booking = await getFlightBooking(id, access ?? null);
  if (!booking || (booking.status !== "confirmed" && booking.status !== "cancelled")) notFound();

  return (
    <>
      <header className="site-header">
        <Link className="brand" href="/" aria-label="Roamora home">
          <span className="brand-mark">R</span>
          <span>ROAMORA</span>
        </Link>
        <nav aria-label="Flight confirmation navigation">
          <Link href="/">Flights</Link>
          <Link href="/stays">Stays</Link>
        </nav>
        <Link className="account-button" href="/account">
          My account
        </Link>
      </header>

      <main className="flight-confirmation-page">
        <section className="flight-confirmation-card">
          <p className="eyebrow">{booking.status === "cancelled" ? "Reservation cancelled" : "Reservation confirmed"}</p>
          <h1>{booking.status === "cancelled" ? "Your flight order was cancelled" : "Your flight order is confirmed"}</h1>
          <p>
            {booking.status === "cancelled" ? "The airline cancellation is confirmed." : "Duffel has accepted your reservation. Keep this page and share the airline reference only with your travel party."}
          </p>

          <dl className="flight-confirmation-details">
            {booking.bookingReference && (
              <div>
                <dt>Airline booking reference</dt>
                <dd>{booking.bookingReference}</dd>
              </div>
            )}
            <div>
              <dt>Provider order</dt>
              <dd>{booking.providerOrderId}</dd>
            </div>
            <div>
              <dt>Booking email</dt>
              <dd>{booking.email}</dd>
            </div>
            <div>
              <dt>Payment</dt>
              <dd>
                {booking.paymentStatus === "captured"
                  ? "Captured"
                  : booking.paymentStatus === "capture_failed"
                    ? "Capture needs attention"
                    : booking.paymentStatus === "cancelled"
                      ? "Canceled"
                      : "Authorization pending"}
              </dd>
            </div>
            <div>
              <dt>Total</dt>
              <dd>
                {new Intl.NumberFormat(undefined, {
                  style: "currency",
                  currency: booking.currency,
                }).format(booking.total)}
              </dd>
            </div>
          </dl>

          {booking.paymentStatus === "capture_failed" && (
            <p className="flight-confirmation-warning" role="alert">
              Your reservation was created, but payment capture could not be
              confirmed. Contact Roamora support before making another booking.
            </p>
          )}
          {booking.paymentStatus === "cancelled" && (
            <p
              className="flight-confirmation-warning is-cancelled"
              role="alert"
            >
              The flight order is confirmed, but Stripe reports that payment
              was canceled. Contact Roamora support immediately.
            </p>
          )}
          {booking.status === "cancelled" && (
            <p className="flight-confirmation-warning" role="status">
              {booking.refundStatus === "refunded"
                ? `A refund of ${new Intl.NumberFormat(undefined, { style: "currency", currency: booking.currency }).format(booking.refundAmount ?? 0)} was sent to your card.`
                : booking.refundStatus === "not_required"
                  ? "The airline cancellation has no cash refund due."
                  : "The airline cancellation is complete. The card refund needs support; please contact Roamora before making another booking."}
            </p>
          )}
          {booking.status === "cancelled" && booking.refundAmount && booking.refundAmount > 0 && booking.refundStatus !== "refunded" && access && (
            <FlightCancellationPanel bookingId={booking.id} accessToken={access} retryRefund />
          )}

          <h2>Itinerary</h2>
          <ol className="flight-confirmation-legs">
            {booking.legs.map((leg, index) => (
              <li key={`${leg.originCode}-${leg.destinationCode}-${index}`}>
                <strong>
                  Flight {index + 1}: {leg.originCode} to {leg.destinationCode}
                </strong>
                <span>Depart: {formatDateTime(leg.departureAt)}</span>
                <span>Arrive: {formatDateTime(leg.arrivalAt)}</span>
              </li>
            ))}
          </ol>
          <p className="flight-checkout-disclaimer">
            This confirmation shows the Duffel flight order and Roamora
            payment status. Ticket issuance, baggage allowances, and changes
            remain subject to airline and consolidator rules.
          </p>
          {booking.status === "confirmed" && booking.paymentStatus === "captured" && access && (
            <FlightCancellationPanel bookingId={booking.id} accessToken={access} />
          )}
          <Link className="search-button flight-confirmation-link" href="/">
            Search another flight
          </Link>
        </section>
      </main>
    </>
  );
}
