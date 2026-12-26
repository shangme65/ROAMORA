"use client";

import Link from "next/link";
import { useState } from "react";
import { Review } from "../types/reviews";

export default function ModerationDashboard() {
  const [moderationKey, setModerationKey] = useState("");
  const [reviews, setReviews] = useState<Review[]>([]);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  async function loadPending() {
    setError("");
    setIsLoading(true);
    try {
      const response = await fetch("/api/reviews?status=pending", {
        headers: { "x-moderation-key": moderationKey },
      });
      const result = (await response.json()) as {
        reviews?: Review[];
        error?: string;
      };
      if (!response.ok) {
        setError(result.error ?? "Pending reviews could not be loaded.");
        setReviews([]);
        setIsLoading(false);
        return;
      }
      setReviews(result.reviews ?? []);
      setIsLoading(false);
    } catch {
      setError("The moderation service is unavailable.");
      setIsLoading(false);
    }
  }

  async function moderateReview(reviewId: string, status: "approved" | "rejected") {
    setError("");
    try {
      const response = await fetch(`/api/reviews/${reviewId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-moderation-key": moderationKey,
        },
        body: JSON.stringify({ status }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(result.error ?? "Moderation could not be completed.");
        return;
      }
      setReviews((current) =>
        current.filter((review) => review.id !== reviewId),
      );
    } catch {
      setError("The moderation service is unavailable.");
    }
  }

  return (
    <>
      <header className="site-header">
        <Link className="brand" href="/" aria-label="Roamora home">
          <span className="brand-mark">R</span>
          <span>ROAMORA</span>
        </Link>
        <nav aria-label="Moderation navigation">
          <Link href="/stays">Stays</Link>
          <Link href="/security">Identity & fraud</Link>
          <Link href="/audit">Audit &amp; reconciliation</Link>
          <span>Review moderation</span>
        </nav>
        <span className="secure-label">Moderator access</span>
      </header>

      <main className="moderation-page">
        <section className="moderation-heading">
          <p className="eyebrow">Trust and safety</p>
          <h1>Review moderation</h1>
          <p>
            Approve verified reviews and investigate abuse reports before
            content appears on property pages.
          </p>
        </section>

        <section className="moderation-key-panel">
          <label>
            <span>Moderation key</span>
            <input
              type="password"
              value={moderationKey}
              onChange={(event) => setModerationKey(event.target.value)}
              placeholder="Enter the local moderation secret"
            />
          </label>
          <button type="button" onClick={loadPending} disabled={isLoading}>
            {isLoading ? "Loading..." : "Load pending reviews"}
          </button>
          {error && <p className="moderation-error">{error}</p>}
        </section>

        <section className="moderation-list">
          {reviews.length === 0 && !isLoading && (
            <div className="moderation-empty">
              <h2>No pending reviews loaded</h2>
              <p>Enter the moderation key to load the review queue.</p>
            </div>
          )}
          {reviews.map((review) => (
            <article className="moderation-card" key={review.id}>
              <div className="moderation-card-heading">
                <div>
                  <p>{review.staySlug}</p>
                  <h2>{review.authorName}</h2>
                  <span>
                    Booking {review.bookingId.slice(0, 8)} · ★ {review.rating}
                  </span>
                </div>
                <span className="pending-badge">Pending</span>
              </div>
              <p className="moderation-text">{review.text}</p>
              <div className="moderation-scores">
                {Object.entries(review.categories).map(([label, score]) => (
                  <span key={label}>
                    {label}: <strong>{score}</strong>
                  </span>
                ))}
              </div>
              {review.reports.length > 0 && (
                <div className="abuse-report-list">
                  <strong>Abuse reports ({review.reports.length})</strong>
                  {review.reports.map((report) => (
                    <div key={report.id}>
                      <span>{report.reason}</span>
                      <p>{report.details || "No details provided."}</p>
                    </div>
                  ))}
                </div>
              )}
              <div className="moderation-actions">
                <button
                  type="button"
                  onClick={() => moderateReview(review.id, "approved")}
                >
                  Approve
                </button>
                <button
                  type="button"
                  onClick={() => moderateReview(review.id, "rejected")}
                >
                  Reject
                </button>
              </div>
            </article>
          ))}
        </section>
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
