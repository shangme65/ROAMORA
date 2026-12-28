"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { Stay, stayInventory } from "../data/stays";
import {
  calculateStayPrice,
  getAverageNightlyRate,
} from "../lib/stayPricing";
import { Review } from "../types/reviews";

const galleryImages = [
  "https://images.unsplash.com/photo-1564501049412-61c2a3083791?auto=format&fit=crop&w=1400&q=85",
  "https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=900&q=85",
  "https://images.unsplash.com/photo-1600566753086-00f18fb6b3ea?auto=format&fit=crop&w=900&q=85",
  "https://images.unsplash.com/photo-1600607687920-4e2a09cf159d?auto=format&fit=crop&w=900&q=85",
];

function nextDate(value: string) {
  const date = new Date(`${value}T00:00:00`);
  date.setDate(date.getDate() + 1);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 10);
}

export default function StayDetail({
  stay,
  initialReviews,
  initialSearch,
}: {
  stay: Stay;
  initialReviews: Review[];
  initialSearch?: {
    checkIn?: string;
    checkOut?: string;
    guests: number;
    rooms: number;
  };
}) {
  const router = useRouter();
  const [showVideo, setShowVideo] = useState(false);
  const [favoriteMessage, setFavoriteMessage] = useState("");
  const [checkIn, setCheckIn] = useState(initialSearch?.checkIn ?? "");
  const [checkOut, setCheckOut] = useState(initialSearch?.checkOut ?? "");
  const [guests, setGuests] = useState(initialSearch?.guests ?? 2);
  const [rooms, setRooms] = useState(initialSearch?.rooms ?? 1);
  const [reviewError, setReviewError] = useState("");
  const [reviewSuccess, setReviewSuccess] = useState("");
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const [reportingReviewId, setReportingReviewId] = useState("");
  const [reportReason, setReportReason] = useState("spam");
  const [reportDetails, setReportDetails] = useState("");
  const [reportMessage, setReportMessage] = useState("");
  const [availabilityMessage, setAvailabilityMessage] = useState("");
  const [nightlyRates, setNightlyRates] = useState<number[]>([]);
  const [isAvailable, setIsAvailable] = useState<boolean | null>(null);
  const [isCheckingAvailability, setIsCheckingAvailability] =
    useState(false);
  const [watchPrice, setWatchPrice] = useState(true);
  const [watchAvailability, setWatchAvailability] = useState(false);
  const [alertMessage, setAlertMessage] = useState("");
  const [alertNeedsLogin, setAlertNeedsLogin] = useState(false);
  const [isCreatingAlert, setIsCreatingAlert] = useState(false);

  useEffect(() => {
    if (initialSearch?.checkIn && initialSearch.checkOut) return;
    const today = new Date();
    const defaultCheckIn = new Date(today);
    const defaultCheckOut = new Date(today);
    defaultCheckIn.setDate(today.getDate() + 30);
    defaultCheckOut.setDate(today.getDate() + 35);
    const toDateString = (date: Date) =>
      new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
        .toISOString()
        .slice(0, 10);
    setCheckIn(toDateString(defaultCheckIn));
    setCheckOut(toDateString(defaultCheckOut));
  }, []);

  useEffect(() => {
    if (!checkIn || !checkOut) return;
    const controller = new AbortController();
    setIsCheckingAvailability(true);
    setAvailabilityMessage("");
    setNightlyRates([]);
    fetch(
      `/api/availability?staySlug=${encodeURIComponent(stay.slug)}&checkIn=${checkIn}&checkOut=${checkOut}&rooms=${rooms}`,
      { signal: controller.signal, cache: "no-store" },
    )
      .then(async (response) => {
        const result = (await response.json()) as {
          available?: boolean;
          nightlyRates?: number[];
          error?: string;
        };
        if (!response.ok) {
          throw new Error(result.error ?? "Availability could not be checked.");
        }
        return result;
      })
      .then((result) => {
        const stayNights = Math.round(
          (new Date(`${checkOut}T00:00:00Z`).getTime() -
            new Date(`${checkIn}T00:00:00Z`).getTime()) /
            86_400_000,
        );
        if (
          !Array.isArray(result.nightlyRates) ||
          result.nightlyRates.length !== stayNights ||
          result.nightlyRates.some(
            (rate) => !Number.isFinite(rate) || rate <= 0,
          )
        ) {
          throw new Error("Date-specific rates could not be loaded.");
        }
        setNightlyRates(result.nightlyRates);
        setIsAvailable(result.available === true);
        setAvailabilityMessage(
          result.available
            ? "Available for these dates"
            : result.error ?? "Not available for these dates",
        );
      })
      .catch((error) => {
        if (error.name !== "AbortError") {
          setAvailabilityMessage(
            error instanceof Error
              ? error.message
              : "Availability could not be checked.",
          );
          setIsAvailable(false);
        }
      })
      .finally(() => setIsCheckingAvailability(false));
    return () => controller.abort();
  }, [checkIn, checkOut, rooms, stay.slug]);

  async function checkOutWithHold() {
    if (!isAvailable) return;
    setIsCheckingAvailability(true);
    setAvailabilityMessage("");
    try {
      const response = await fetch("/api/availability", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          staySlug: stay.slug,
          checkIn,
          checkOut,
          rooms,
        }),
      });
      const result = (await response.json()) as {
        hold?: { id: string };
        error?: string;
      };
      if (!response.ok || !result.hold) {
        setAvailabilityMessage(
          result.error ?? "Those dates are no longer available.",
        );
        setIsAvailable(false);
        return;
      }
      router.push(
        `/checkout?stay=${stay.slug}&checkIn=${checkIn}&checkOut=${checkOut}&guests=${guests}&rooms=${rooms}&holdId=${result.hold.id}`,
      );
    } catch {
      setAvailabilityMessage("A temporary hold could not be created.");
    } finally {
      setIsCheckingAvailability(false);
    }
  }

  async function createTravelAlert() {
    setAlertMessage("");
    setAlertNeedsLogin(false);
    setIsCreatingAlert(true);
    try {
      const response = await fetch("/api/account/alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          staySlug: stay.slug,
          checkIn,
          checkOut,
          rooms,
          watchPrice,
          watchAvailability,
        }),
      });
      const result = (await response.json()) as {
        alert?: { id: string };
        error?: string;
      };
      if (response.status === 401) {
        setAlertNeedsLogin(true);
        setAlertMessage("Sign in to save this alert.");
        return;
      }
      if (!response.ok || !result.alert) {
        setAlertMessage(result.error ?? "Your alert could not be saved.");
        return;
      }
      setAlertMessage("Alert saved. Manage it anytime from your account.");
    } catch {
      setAlertMessage("Your alert could not be saved. Please try again.");
    } finally {
      setIsCreatingAlert(false);
    }
  }

  const nights =
    checkIn && checkOut
      ? Math.max(
          1,
          Math.round(
            (new Date(`${checkOut}T00:00:00Z`).getTime() -
              new Date(`${checkIn}T00:00:00Z`).getTime()) /
              86_400_000,
          ),
        )
      : 5;
  const currentNightlyRates =
    nightlyRates.length === nights ? nightlyRates : undefined;
  const price = calculateStayPrice({
    stay,
    nights,
    rooms,
    currency: "USD",
    nightlyRates: currentNightlyRates,
  });
  const averageNightlyRate = currentNightlyRates
    ? getAverageNightlyRate(currentNightlyRates)
    : stay.price;
  const related = stayInventory
    .filter((item) => item.slug !== stay.slug)
    .slice(0, 3);

  async function saveFavorite() {
    setFavoriteMessage("");
    try {
      const response = await fetch("/api/account/favorites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ staySlug: stay.slug }),
      });
      const result = (await response.json()) as { error?: string };
      if (response.status === 401) {
        window.location.href = "/login";
        return;
      }

      if (!response.ok) {
        setFavoriteMessage(result.error ?? "Favorite could not be saved.");
        return;
      }
      setFavoriteMessage("Saved to your favorites.");
    } catch {
      setFavoriteMessage("The account service is unavailable.");
    }
  }

  async function submitReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setReviewError("");
    setReviewSuccess("");
    setIsSubmittingReview(true);
    const formData = new FormData(form);
    const categories = {
      cleanliness: Number(formData.get("cleanliness")),
      location: Number(formData.get("location")),
      comfort: Number(formData.get("comfort")),
      communication: Number(formData.get("communication")),
      value: Number(formData.get("value")),
    };

    try {
      const response = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          staySlug: stay.slug,
          bookingId: String(formData.get("bookingId") ?? ""),
          rating: Number(formData.get("rating")),
          categories,
          text: String(formData.get("text") ?? ""),
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (response.status === 401) {
        window.location.href = "/login";
        return;
      }
      if (!response.ok) {
        setReviewError(result.error ?? "Review could not be submitted.");
        setIsSubmittingReview(false);
        return;
      }
      setReviewSuccess(
        "Review submitted for moderation. It will appear after approval.",
      );
      form.reset();
      setIsSubmittingReview(false);
    } catch {
      setReviewError("The review service is unavailable.");
      setIsSubmittingReview(false);
    }
  }

  async function submitReport(reviewId: string) {
    setReportMessage("");
    try {
      const response = await fetch(`/api/reviews/${reviewId}/reports`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reason: reportReason,
          details: reportDetails,
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (response.status === 401) {
        window.location.href = "/login";
        return;
      }
      if (!response.ok) {
        setReportMessage(result.error ?? "Report could not be submitted.");
        return;
      }
      setReportMessage("Report submitted for moderation.");
      setReportingReviewId("");
      setReportDetails("");
    } catch {
      setReportMessage("The report service is unavailable.");
    }
  }

  return (
    <>
      <header className="site-header">
        <Link className="brand" href="/" aria-label="Roamora home">
          <span className="brand-mark">R</span>
          <span>ROAMORA</span>
        </Link>
        <nav aria-label="Main navigation">
          <Link href="/">Flights</Link>
          <Link href="/stays">Stays</Link>
          <a href="#reviews">Reviews</a>
        </nav>
        <Link className="account-button" href="/account">
          My account
        </Link>
      </header>

      <main className="detail-page">
        <div className="detail-breadcrumb">
          <Link href="/stays">← Back to stays</Link>
          <span>{stay.type} · {stay.location}</span>
        </div>

        <section className="detail-heading">
          <div>
            <p className="eyebrow">{stay.type} in {stay.location}</p>
            <h1>{stay.name}</h1>
            <p>
              ★ {stay.rating} · {stay.reviewCount} verified reviews ·
              Up to {stay.capacity} guests
            </p>
          </div>
          <button
            className="video-button"
            type="button"
            onClick={() => setShowVideo(true)}
          >
            ▶ Watch property video
          </button>
          <button
            className="favorite-button"
            type="button"
            onClick={saveFavorite}
          >
            ♡ Save to favorites
          </button>
          {favoriteMessage && (
            <p className="favorite-message">{favoriteMessage}</p>
          )}
        </section>

        <section className="photo-gallery" aria-label="Property photos">
          {galleryImages.map((image, index) => (
            <img
              key={image}
              src={image}
              alt={`${stay.name} property view ${index + 1}`}
              className={index === 0 ? "gallery-primary" : ""}
            />
          ))}
        </section>

        <div className="detail-layout">
          <div>
            <section className="detail-section">
              <h2>About this stay</h2>
              <p>{stay.description}</p>
              <div className="configuration-grid">
                <div>
                  <span>Room setup</span>
                  <strong>{stay.roomConfiguration}</strong>
                </div>
                <div>
                  <span>Beds</span>
                  <strong>{stay.bedConfiguration}</strong>
                </div>
                <div>
                  <span>Capacity</span>
                  <strong>Up to {stay.capacity} guests</strong>
                </div>
              </div>
            </section>

            <section className="detail-section">
              <h2>Amenities</h2>
              <div className="amenities-grid">
                {stay.amenities.map((amenity) => (
                  <span key={amenity}>✓ {amenity}</span>
                ))}
                <span>✓ Air conditioning</span>
                <span>✓ Fresh linens</span>
                <span>✓ Self check-in</span>
              </div>
            </section>

            <section className="detail-section">
              <h2>Location</h2>
              <p>
                The exact address is shown only after booking. The map indicates
                the approximate area to protect guest and host privacy.
              </p>
              <div className="privacy-map">
                <div className="privacy-pin" aria-hidden="true">●</div>
                <span>Approximate location · {stay.location}</span>
              </div>
            </section>

            <section className="detail-section">
              <h2>House rules</h2>
              <ul className="rules-list">
                {stay.houseRules.map((rule) => (
                  <li key={rule}>{rule}</li>
                ))}
              </ul>
            </section>

            <section className="detail-section">
              <h2>Cancellation and refund</h2>
              <div className="policy-grid">
                <div>
                  <span>Cancellation</span>
                  <p>{stay.cancellationPolicy}</p>
                </div>
                <div>
                  <span>Refund</span>
                  <p>{stay.refundPolicy}</p>
                </div>
              </div>
            </section>

            <section className="detail-section" id="reviews">
              <div className="review-heading">
                <div>
                  <p className="eyebrow">Verified booking reviews</p>
                  <h2>★ {stay.rating} · {stay.reviewCount} reviews</h2>
                </div>
                <span className="verified-badge">✓ Verified stays only</span>
              </div>
              <div className="score-grid">
                {Object.entries(stay.reviewCategories).map(([label, score]) => (
                  <div key={label}>
                    <span>{label}</span>
                    <strong>{score}</strong>
                  </div>
                ))}
              </div>
              {stay.reviews.map((review) => (
                <article className="review-card" key={review.author}>
                  <div>
                    <strong>{review.author}</strong>
                    <span>{review.date} · Verified booking</span>
                  </div>
                  <p>{review.text}</p>
                </article>
              ))}
              {initialReviews.map((review) => (
                <article className="review-card" key={review.id}>
                  <div>
                    <strong>{review.authorName}</strong>
                    <span>
                      {new Intl.DateTimeFormat("en-US", {
                        month: "long",
                        year: "numeric",
                        timeZone: "UTC",
                      }).format(new Date(review.createdAt))}
                      {" "}· Verified booking
                    </span>
                  </div>
                  <p>{review.text}</p>
                  <div className="review-score-line">
                    <strong>★ {review.rating}</strong>
                    <span>
                      Cleanliness {review.categories.cleanliness} · Location{" "}
                      {review.categories.location} · Comfort{" "}
                      {review.categories.comfort} · Communication{" "}
                      {review.categories.communication} · Value{" "}
                      {review.categories.value}
                    </span>
                  </div>
                  <button
                    className="report-button"
                    type="button"
                    onClick={() => setReportingReviewId(review.id)}
                  >
                    Report abuse
                  </button>
                  {reportingReviewId === review.id && (
                    <div className="report-form">
                      <label>
                        <span>Reason</span>
                        <select
                          value={reportReason}
                          onChange={(event) =>
                            setReportReason(event.target.value)
                          }
                        >
                          <option value="spam">Spam</option>
                          <option value="offensive">Offensive content</option>
                          <option value="false-information">
                            False information
                          </option>
                          <option value="personal-information">
                            Personal information
                          </option>
                          <option value="other">Other</option>
                        </select>
                      </label>
                      <label>
                        <span>Details</span>
                        <textarea
                          value={reportDetails}
                          onChange={(event) =>
                            setReportDetails(event.target.value)
                          }
                          maxLength={500}
                          placeholder="Describe the concern"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => submitReport(review.id)}
                      >
                        Submit report
                      </button>
                      <button
                        type="button"
                        onClick={() => setReportingReviewId("")}
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </article>
              ))}
              <div className="host-response">
                <strong>Host response</strong>
                <p>{stay.hostResponse}</p>
              </div>
            </section>

            <section className="detail-section">
              <p className="eyebrow">Verified traveler review</p>
              <h2>Share your experience</h2>
              <p>
                Reviews require a confirmed booking reference and are checked
                by a moderator before publishing.
              </p>
              <form className="review-form" onSubmit={submitReview}>
                <label className="full-field">
                  <span>Booking reference</span>
                  <input
                    name="bookingId"
                    placeholder="Paste your booking ID"
                    required
                  />
                </label>
                <label>
                  <span>Overall rating</span>
                  <select name="rating" defaultValue="5">
                    {[5, 4, 3, 2, 1].map((score) => (
                      <option value={score} key={score}>
                        {score} stars
                      </option>
                    ))}
                  </select>
                </label>
                {[
                  "cleanliness",
                  "location",
                  "comfort",
                  "communication",
                  "value",
                ].map((category) => (
                  <label key={category}>
                    <span>{category}</span>
                    <select name={category} defaultValue="5">
                      {[5, 4, 3, 2, 1].map((score) => (
                        <option value={score} key={score}>
                          {score}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
                <label className="full-field">
                  <span>Your review</span>
                  <textarea
                    name="text"
                    minLength={20}
                    maxLength={1000}
                    placeholder="Tell future travelers about your stay"
                    required
                  />
                </label>
                {reviewError && (
                  <p className="review-error full-field">{reviewError}</p>
                )}
                {reviewSuccess && (
                  <p className="review-success full-field">{reviewSuccess}</p>
                )}
                {reportMessage && (
                  <p className="review-success full-field">{reportMessage}</p>
                )}
                <button
                  className="review-submit"
                  type="submit"
                  disabled={isSubmittingReview}
                >
                  {isSubmittingReview ? "Submitting..." : "Submit review"}
                </button>
              </form>
            </section>

            <section className="detail-section">
              <h2>Nearby attractions</h2>
              <div className="attraction-list">
                {stay.nearbyAttractions.map((attraction) => (
                  <span key={attraction}>⌖ {attraction}</span>
                ))}
              </div>
              <p><Link href="/experiences">Explore official Lisbon experiences and transport information</Link></p>
            </section>
          </div>

          <aside className="booking-card">
            <div className="booking-price">
              <strong>${averageNightlyRate.toFixed(2)}</strong>
              <span> avg / night</span>
            </div>
            <div className="booking-dates">
              <label>
                <span>Check-in</span>
                <input
                  type="date"
                  aria-label="Check-in date"
                  value={checkIn}
                  onChange={(event) => {
                    setNightlyRates([]);
                    setCheckIn(event.target.value);
                    if (checkOut <= event.target.value) {
                      setCheckOut(nextDate(event.target.value));
                    }
                  }}
                />
              </label>
              <label>
                <span>Check-out</span>
                <input
                  type="date"
                  aria-label="Check-out date"
                  min={checkIn ? nextDate(checkIn) : undefined}
                  value={checkOut}
                  onChange={(event) => {
                    setNightlyRates([]);
                    setCheckOut(event.target.value);
                  }}
                />
              </label>
            </div>
            <label className="booking-guests">
              <span>Guests</span>
              <select
                value={guests}
                onChange={(event) => setGuests(Number(event.target.value))}
              >
                {Array.from({ length: stay.capacity }, (_, index) => index + 1).map((count) => (
                  <option value={count} key={count}>
                    {count} guest{count === 1 ? "" : "s"}
                  </option>
                ))}
              </select>
            </label>
            <label className="booking-guests">
              <span>Rooms</span>
              <select
                value={rooms}
                onChange={(event) => setRooms(Number(event.target.value))}
              >
                {[1, 2, 3, 4].map((count) => (
                  <option value={count} key={count}>
                    {count} room{count === 1 ? "" : "s"}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="reserve-button"
              type="button"
              disabled={!isAvailable || isCheckingAvailability}
              onClick={checkOutWithHold}
            >
              {isCheckingAvailability
                ? "Checking..."
                : isAvailable
                  ? "Continue to checkout"
                  : "Not available"}
            </button>
            {availabilityMessage && (
              <p className="availability-message">{availabilityMessage}</p>
            )}
            <div className="stay-alert-panel">
              <p className="eyebrow">Travel alerts</p>
              <label>
                <input
                  type="checkbox"
                  checked={watchPrice}
                  onChange={(event) => setWatchPrice(event.target.checked)}
                />
                Notify me if the average nightly price drops
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={watchAvailability}
                  onChange={(event) =>
                    setWatchAvailability(event.target.checked)
                  }
                />
                Notify me when these dates become available
              </label>
              <button
                className="stay-alert-button"
                type="button"
                disabled={
                  isCreatingAlert ||
                  (!watchPrice && !watchAvailability) ||
                  !checkIn ||
                  !checkOut
                }
                onClick={createTravelAlert}
              >
                {isCreatingAlert ? "Saving alert..." : "Create alert"}
              </button>
              {alertMessage && (
                <p className="stay-alert-message" role="status">
                  {alertMessage}
                  {alertNeedsLogin && (
                    <>
                      {" "}
                      <Link href="/login">Sign in</Link>
                    </>
                  )}
                  {alertMessage.startsWith("Alert saved") && (
                    <>
                      {" "}
                      <Link href="/account#travel-alerts">View alerts</Link>
                    </>
                  )}
                </p>
              )}
              <p className="stay-alert-note">
                Checked hourly against date-specific rates and live inventory.
              </p>
            </div>
            <p className="booking-note">You will not be charged yet.</p>
            <div className="price-breakdown">
              <div>
                <span>
                  Accommodation · {nights} night{nights === 1 ? "" : "s"} ·{" "}
                  {rooms} room{rooms === 1 ? "" : "s"}
                </span>
                <strong>${price.subtotal.toFixed(2)}</strong>
              </div>
              <div>
                <span>Cleaning fee</span>
                <strong>${stay.cleaningFee}</strong>
              </div>
              <div>
                <span>Taxes and mandatory charges</span>
                <strong>${price.taxes.toFixed(2)}</strong>
              </div>
              <div className="price-total">
                <span>Total</span>
                <strong>${price.totalUsd.toFixed(2)}</strong>
              </div>
            </div>
          </aside>
        </div>

        <section className="related-section">
          <p className="eyebrow">More places to consider</p>
          <h2>Similar properties</h2>
          <div className="related-grid">
            {related.map((item) => (
              <Link
                className="related-card"
                href={`/stays/${item.slug}`}
                key={item.slug}
              >
                <div
                  className="related-photo"
                  style={{ backgroundColor: item.color }}
                >
                  <span>{item.type}</span>
                </div>
                <div>
                  <p>{item.location}</p>
                  <h3>{item.name}</h3>
                  <span>★ {item.rating} · ${item.price} / night</span>
                </div>
              </Link>
            ))}
          </div>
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

      {showVideo && (
        <div
          className="video-modal"
          role="dialog"
          aria-modal="true"
          aria-label={`${stay.name} video tour`}
        >
          <button
            className="video-close"
            type="button"
            aria-label="Close video"
            onClick={() => setShowVideo(false)}
          >
            ×
          </button>
          <video controls autoPlay muted>
            <source
              src="https://storage.googleapis.com/coverr-main/mp4/Mt_Baker.mp4"
              type="video/mp4"
            />
          </video>
          <p>Property tour preview</p>
        </div>
      )}
    </>
  );
}
