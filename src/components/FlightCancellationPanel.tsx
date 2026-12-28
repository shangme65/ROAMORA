"use client";

import { useState } from "react";

type CancellationQuote = {
  id: string;
  refundAmount: number;
  currency: string;
  refundTo: string;
  expiresAt?: string;
};

export default function FlightCancellationPanel({ bookingId, accessToken, retryRefund = false }: { bookingId: string; accessToken: string; retryRefund?: boolean }) {
  const [quote, setQuote] = useState<CancellationQuote | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [complete, setComplete] = useState(false);
  const [refund, setRefund] = useState<{ amount: number; currency: string } | null>(null);

  async function requestQuote() {
    setIsLoading(true); setError("");
    try {
      const response = await fetch(`/api/flights/bookings/${encodeURIComponent(bookingId)}/cancellation`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessToken, action: "quote" }),
      });
      const result = await response.json() as { error?: string; quote?: CancellationQuote };
      if (!response.ok || !result.quote) throw new Error(result.error ?? "A cancellation quote could not be created.");
      setQuote(result.quote);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "A cancellation quote could not be created."); }
    finally { setIsLoading(false); }
  }

  async function confirmCancellation() {
    if (!quote) return;
    setIsLoading(true); setError("");
    try {
      const response = await fetch(`/api/flights/bookings/${encodeURIComponent(bookingId)}/cancellation`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessToken, action: "confirm", quoteId: quote.id }),
      });
      const result = await response.json() as { error?: string; cancellationComplete?: boolean; refundAmount?: number; currency?: string };
      if (!response.ok || !result.cancellationComplete) throw new Error(result.error ?? "The cancellation could not be confirmed.");
      setRefund(typeof result.refundAmount === "number" && result.refundAmount > 0 ? { amount: result.refundAmount, currency: result.currency ?? quote.currency } : null);
      setComplete(true);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The cancellation could not be confirmed."); }
    finally { setIsLoading(false); }
  }

  async function retryCardRefund() {
    setIsLoading(true); setError("");
    try {
      const response = await fetch(`/api/flights/bookings/${encodeURIComponent(bookingId)}/cancellation`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessToken, action: "retry-refund" }),
      });
      const result = await response.json() as { error?: string; cancellationComplete?: boolean; refundAmount?: number; currency?: string };
      if (!response.ok || !result.cancellationComplete) throw new Error(result.error ?? "The refund could not be confirmed.");
      setRefund(typeof result.refundAmount === "number" && result.refundAmount > 0 ? { amount: result.refundAmount, currency: result.currency ?? "USD" } : null);
      setComplete(true);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The refund could not be confirmed."); }
    finally { setIsLoading(false); }
  }

  if (complete) return <section className="flight-cancellation-panel" aria-live="polite"><h2>Flight cancelled</h2><p>{refund ? `Your refund of ${new Intl.NumberFormat(undefined, { style: "currency", currency: refund.currency }).format(refund.amount)} has been sent to your card. It may take several business days to appear.` : "The airline cancelled this booking with no cash refund due."}</p></section>;

  if (retryRefund) return <section className="flight-cancellation-panel" aria-live="polite"><h2>Card refund needs attention</h2><p>The airline cancellation is complete. Retry the card refund or contact Roamora support if it still cannot be confirmed.</p><button className="flight-cancel-button" type="button" disabled={isLoading} onClick={() => void retryCardRefund()}>{isLoading ? "Checking refund…" : "Retry card refund"}</button>{error && <p className="flight-confirmation-warning" role="alert">{error}</p>}</section>;

  return (
    <section className="flight-cancellation-panel" aria-live="polite">
      <h2>Cancel this flight</h2>
      <p>Request a cancellation quote to see the airline’s refund terms. Your booking will not be cancelled until you review and confirm the quote.</p>
      {!quote ? <button className="flight-cancel-button" type="button" disabled={isLoading} onClick={() => void requestQuote()}>{isLoading ? "Getting quote…" : "Get cancellation quote"}</button> : (
        <div className="flight-cancellation-quote">
          <p><strong>Estimated card refund:</strong> {new Intl.NumberFormat(undefined, { style: "currency", currency: quote.currency }).format(quote.refundAmount)}</p>
          <p>The refund quote is subject to the airline’s conditions and expires{quote.expiresAt ? ` ${new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(quote.expiresAt))}` : " soon"}.</p>
          <div className="flight-cancellation-actions">
            <button className="flight-cancel-button" type="button" disabled={isLoading} onClick={() => void confirmCancellation()}>{isLoading ? "Cancelling…" : "Confirm cancellation"}</button>
            <button className="flight-cancel-secondary" type="button" disabled={isLoading} onClick={() => { setQuote(null); setError(""); }}>Keep flight</button>
          </div>
        </div>
      )}
      {error && <p className="flight-confirmation-warning" role="alert">{error}</p>}
    </section>
  );
}
