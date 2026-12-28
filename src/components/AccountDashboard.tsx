"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useMemo, useState } from "react";
import type { SavedSearch } from "../lib/accountStore";
import type { Booking } from "../lib/bookingStore";
import type { FlightLeg } from "../types/flights";
import type { LoyaltySummary } from "../lib/loyaltyStore";
import { getStayBySlug } from "../data/stays";
import { getPersonalizedStayRecommendations } from "../lib/stayRecommendations";
import type { IdentityVerification } from "../types/trust";
import SupportCenter from "./SupportCenter";
import TravelAlertCenter from "./TravelAlertCenter";

type LiveNotification = {
  id: string;
  channel: "email" | "sms" | "push" | "in_app";
  eventType: string;
  subject?: string;
  body: string;
  status: string;
  createdAt: string;
};

type FlightTrip = {
  id: string;
  airline: string;
  legs: FlightLeg[];
  total: number;
  currency: string;
  status: "confirmed" | "cancelled";
  bookingReference?: string;
  createdAt: string;
  confirmationUrl: string;
};

type AccountDashboardProps = {
  account: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    favorites: string[];
    savedSearches: SavedSearch[];
    createdAt: string;
  };
  bookings: Booking[];
  flightBookings: FlightTrip[];
  identity?: IdentityVerification;
  loyalty: LoyaltySummary;
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00Z`));
}

function formatActivityDate(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(value));
}

export default function AccountDashboard({
  account,
  bookings,
  flightBookings,
  identity,
  loyalty,
}: AccountDashboardProps) {
  const router = useRouter();
  const [favorites, setFavorites] = useState(account.favorites);
  const [savedSearches, setSavedSearches] = useState(account.savedSearches);
  const [error, setError] = useState("");
  const [identityStatus, setIdentityStatus] = useState(identity);
  const [identityMessage, setIdentityMessage] = useState("");
  const [isSubmittingIdentity, setIsSubmittingIdentity] = useState(false);
  const [emailNotifications, setEmailNotifications] = useState(true);
  const [smsNotifications, setSmsNotifications] = useState(false);
  const [pushNotifications, setPushNotifications] = useState(false);
  const [notificationPhone, setNotificationPhone] = useState("");
  const [notificationMessage, setNotificationMessage] = useState("");
  const [browserPushMessage, setBrowserPushMessage] = useState("");
  const [liveNotifications, setLiveNotifications] = useState<
    LiveNotification[]
  >([]);

  useEffect(() => {
    fetch("/api/notifications")
      .then((response) => response.json())
      .then(
        (result: {
          preferences?: {
            emailEnabled: boolean;
            smsEnabled: boolean;
            pushEnabled: boolean;
            phone?: string;
          };
        }) => {
          if (!result.preferences) return;
          setEmailNotifications(result.preferences.emailEnabled);
          setSmsNotifications(result.preferences.smsEnabled);
          setPushNotifications(result.preferences.pushEnabled);
          setNotificationPhone(result.preferences.phone ?? "");
          setLiveNotifications(
            (
              (result as { notifications?: LiveNotification[] }).notifications ??
              []
            ).slice(0, 20),
          );
        },
      )
      .catch(() => undefined);

    const events = new EventSource("/api/notifications/stream");
    const addNotification = (event: MessageEvent) => {
      const notification = JSON.parse(event.data) as LiveNotification;
      setLiveNotifications((current) => {
        if (current.some((item) => item.id === notification.id)) {
          return current;
        }
        return [notification, ...current].slice(0, 20);
      });
    };
    const receiveSnapshot = (event: MessageEvent) => {
      const notifications = JSON.parse(event.data) as LiveNotification[];
      setLiveNotifications(notifications.slice(0, 20));
    };
    events.addEventListener("notification", addNotification);
    events.addEventListener("snapshot", receiveSnapshot);
    return () => events.close();
  }, []);

  function urlBase64ToUint8Array(base64String: string) {
    const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding)
      .replace(/-/g, "+")
      .replace(/_/g, "/");
    const raw = window.atob(base64);
    return Uint8Array.from([...raw].map((character) => character.charCodeAt(0)));
  }

  async function enableBrowserPush() {
    setBrowserPushMessage("");
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      setBrowserPushMessage("Browser push is not supported in this browser.");
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setBrowserPushMessage("Notification permission was not granted.");
        return;
      }
      const keyResponse = await fetch("/api/push/public-key");
      const keyResult = (await keyResponse.json()) as {
        publicKey?: string;
        error?: string;
      };
      if (!keyResponse.ok || !keyResult.publicKey) {
        setBrowserPushMessage(
          keyResult.error ?? "Browser push is not configured.",
        );
        return;
      }
      const registration = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(keyResult.publicKey),
      });
      const response = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(subscription),
      });
      if (!response.ok) {
        setBrowserPushMessage("Subscription could not be saved.");
        return;
      }
      setPushNotifications(true);
      setBrowserPushMessage("Browser push enabled.");
    } catch {
      setBrowserPushMessage("Browser push could not be enabled.");
    }
  }

  async function disableBrowserPush() {
    setBrowserPushMessage("");
    try {
      const registration =
        await navigator.serviceWorker.getRegistration("/sw.js");
      const subscription =
        await registration?.pushManager.getSubscription();
      await subscription?.unsubscribe();
      await fetch("/api/push/subscribe", { method: "DELETE" });
      setPushNotifications(false);
      setBrowserPushMessage("Browser push disabled.");
    } catch {
      setBrowserPushMessage("Browser push could not be disabled.");
    }
  }

  async function saveNotificationPreferences(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    setNotificationMessage("");
    try {
      const response = await fetch("/api/notifications", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          emailEnabled: emailNotifications,
          smsEnabled: smsNotifications,
          pushEnabled: pushNotifications,
          phone: notificationPhone.trim() || undefined,
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        setNotificationMessage(
          result.error ?? "Notification preferences could not be saved.",
        );
        return;
      }
      setNotificationMessage("Notification preferences saved.");
    } catch {
      setNotificationMessage("The notification service is unavailable.");
    }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  async function removeFavorite(staySlug: string) {
    setError("");
    const response = await fetch("/api/account/favorites", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ staySlug }),
    });
    const result = (await response.json()) as {
      favorites?: string[];
      error?: string;
    };
    if (!response.ok) {
      setError(result.error ?? "Favorite could not be removed.");
      return;
    }
    setFavorites(result.favorites ?? []);
  }

  async function removeSavedSearch(searchId: string) {
    setError("");
    const response = await fetch("/api/account/saved-searches", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ searchId }),
    });
    const result = (await response.json()) as {
      savedSearches?: SavedSearch[];
      error?: string;
    };
    if (!response.ok) {
      setError(result.error ?? "Saved search could not be removed.");
      return;
    }

    setSavedSearches(result.savedSearches ?? []);
  }

  async function submitIdentity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIdentityMessage("");
    setIsSubmittingIdentity(true);
    const formData = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/identity", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentType: String(formData.get("documentType") ?? ""),
          countryCode: String(formData.get("countryCode") ?? "")
            .trim()
            .toUpperCase(),
          documentLastFour: String(
            formData.get("documentLastFour") ?? "",
          ),
        }),
      });
      const result = (await response.json()) as {
        verification?: IdentityVerification;
        error?: string;
      };
      if (!response.ok || !result.verification) {
        setIdentityMessage(
          result.error ?? "Identity request could not be submitted.",
        );
        setIsSubmittingIdentity(false);
        return;
      }
      setIdentityStatus(result.verification);
      setIdentityMessage(
        "Verification request submitted for review.",
      );
      setIsSubmittingIdentity(false);
    } catch {
      setIdentityMessage("The identity service is unavailable.");
      setIsSubmittingIdentity(false);
    }
  }

  const upcoming = bookings.filter(
    (booking) =>
      booking.status === "confirmed" &&
      booking.checkOut >= new Date().toISOString().slice(0, 10),
  );
  const past = bookings.filter(
    (booking) =>
      booking.status === "cancelled" ||
      booking.checkOut < new Date().toISOString().slice(0, 10),
  );
  const today = new Date().toISOString().slice(0, 10);
  const upcomingFlights = flightBookings.filter((flight) =>
    flight.status === "confirmed" &&
    (flight.legs[flight.legs.length - 1]?.arrivalAt.slice(0, 10) ?? "") >= today,
  );
  const pastFlights = flightBookings.filter((flight) =>
    flight.status === "cancelled" ||
    (flight.legs[flight.legs.length - 1]?.arrivalAt.slice(0, 10) ?? "") < today,
  );
  const upcomingTrips = [
    ...upcoming.map((booking) => ({
      key: `stay-${booking.id}`,
      kind: "Stay",
      title: booking.stayName,
      location: booking.stayLocation,
      start: booking.checkIn,
      end: booking.checkOut,
      details: `${booking.nights} nights · ${booking.guests} guests`,
      total: booking.total,
      currency: booking.currency,
      href: `/bookings/${booking.id}`,
    })),
    ...upcomingFlights.map((flight) => {
      const firstLeg = flight.legs[0];
      const lastLeg = flight.legs[flight.legs.length - 1];
      return {
        key: `flight-${flight.id}`,
        kind: "Flight",
        title: `${firstLeg?.originCode ?? "Flight"} → ${lastLeg?.destinationCode ?? ""}`,
        location: flight.airline,
        start: firstLeg?.departureAt.slice(0, 10) ?? today,
        end: lastLeg?.arrivalAt.slice(0, 10) ?? today,
        details: `${flight.legs.length} leg${flight.legs.length === 1 ? "" : "s"}${flight.bookingReference ? ` · Ref ${flight.bookingReference}` : ""}`,
        total: flight.total,
        currency: flight.currency,
        href: flight.confirmationUrl,
      };
    }),
  ].sort((first, second) => first.start.localeCompare(second.start));
  const tripHistory = [
    ...past.map((booking) => ({
      key: `stay-${booking.id}`,
      title: booking.stayName,
      date: booking.checkIn,
      status: booking.status,
      href: `/bookings/${booking.id}`,
    })),
    ...pastFlights.map((flight) => ({
      key: `flight-${flight.id}`,
      title: `${flight.airline}: ${flight.legs.map((leg) => `${leg.originCode} → ${leg.destinationCode}`).join(" · ")}`,
      date: flight.legs[0]?.departureAt.slice(0, 10) ?? flight.createdAt.slice(0, 10),
      status: flight.status === "cancelled" ? "cancelled" : "completed",
      href: flight.confirmationUrl,
    })),
  ].sort((first, second) => second.date.localeCompare(first.date));
  const recommendations = useMemo(
    () =>
      getPersonalizedStayRecommendations({
        favorites,
        savedSearches,
        bookings,
      }),
    [favorites, savedSearches, bookings],
  );

  return (
    <>
      <header className="site-header">
        <Link className="brand" href="/" aria-label="Roamora home">
          <span className="brand-mark">R</span>
          <span>ROAMORA</span>
        </Link>
        <nav aria-label="Account navigation">
          <Link href="/">Flights</Link>
          <Link href="/stays">Stays</Link>
          <span>My trips</span>
        </nav>
        <button className="account-button" type="button" onClick={logout}>
          Sign out
        </button>
      </header>

      <main className="account-page">
        <section className="account-heading">
          <p className="eyebrow">Traveler dashboard</p>
          <h1>Welcome, {account.firstName}</h1>
          <p>{account.email}</p>
          <Link className="partner-account-cta" href="/partners">
            List your property
          </Link>
        </section>

        {error && <p className="account-error">{error}</p>}

        <section className="account-section loyalty-section">
          <div className="account-section-heading">
            <div>
              <p className="eyebrow">Roamora rewards</p>
              <h2>Loyalty points</h2>
            </div>
            <span>{loyalty.balance.toLocaleString()} points</span>
          </div>
          <div className="loyalty-balance-card">
            <strong>{loyalty.balance.toLocaleString()}</strong>
            <span>available points</span>
            <p>
              Earn 100 points for each confirmed, paid booking made after
              enrollment. Canceled, refunded, or unpaid bookings do not earn
              points. Redemption is not available yet.
            </p>
          </div>
          <h3 className="loyalty-activity-heading">Recent reward activity</h3>
          {loyalty.activity.length > 0 ? (
            <ul className="loyalty-activity-list">
              {loyalty.activity.map((item) => (
                <li key={`${item.bookingType}-${item.bookingId}`}>
                  <div>
                    <strong>{item.description}</strong>
                    <span>
                      {item.bookingType === "stay"
                        ? "Stay booking"
                        : "Flight booking"}{" "}
                      · {formatActivityDate(item.createdAt)}
                    </span>
                  </div>
                  <strong>+{item.points} points</strong>
                </li>
              ))}
            </ul>
          ) : (
            <p className="loyalty-empty">
              Your eligible bookings will appear here after payment is
              confirmed.
            </p>
          )}
        </section>

        <section className="account-section identity-section">
          <div className="account-section-heading">
            <div>
              <p className="eyebrow">Trust and safety</p>
              <h2>Identity verification</h2>
            </div>
            <span className={`identity-status status-${identityStatus?.status ?? "none"}`}>
              {identityStatus?.status ?? "Not submitted"}
            </span>
          </div>
          {identityStatus?.status === "verified" ? (
            <div className="identity-success">
              <strong>Identity verified</strong>
              <p>
                Your account has completed the verification review.
              </p>
            </div>
          ) : (
            <form className="identity-form" onSubmit={submitIdentity}>
              <p>
                Submit a verification request for manual review. Only the
                document type, country, and final four digits are stored.
              </p>
              <label>
                <span>Document type</span>
                <select name="documentType" required>
                  <option value="passport">Passport</option>
                  <option value="national-id">National ID</option>
                  <option value="drivers-license">Driver's license</option>
                </select>
              </label>
              <label>
                <span>Country code</span>
                <input
                  name="countryCode"
                  placeholder="US"
                  minLength={2}
                  maxLength={2}
                  required
                />
              </label>
              <label>
                <span>Final four document digits</span>
                <input
                  name="documentLastFour"
                  inputMode="numeric"
                  pattern="[0-9]{4}"
                  maxLength={4}
                  placeholder="1234"
                  required
                />
              </label>
              <button type="submit" disabled={isSubmittingIdentity}>
                {isSubmittingIdentity
                  ? "Submitting..."
                  : identityStatus?.status === "rejected"
                    ? "Submit another request"
                    : "Request verification"}
              </button>
              {identityMessage && (
                <p className="identity-message">{identityMessage}</p>
              )}
              {identityStatus?.reviewerNotes && (
                <p className="identity-review-note">
                  Review note: {identityStatus.reviewerNotes}
                </p>
              )}
            </form>
          )}
        </section>

        <section className="account-section">
          <div className="account-section-heading">
            <div>
              <p className="eyebrow">Communication preferences</p>
              <h2>Notifications</h2>
            </div>
          </div>
          <form
            className="notification-preferences"
            onSubmit={saveNotificationPreferences}
          >
            <label>
              <input
                type="checkbox"
                checked={emailNotifications}
                onChange={(event) =>
                  setEmailNotifications(event.target.checked)
                }
              />
              Email notifications
            </label>
            <label>
              <input
                type="checkbox"
                checked={smsNotifications}
                onChange={(event) =>
                  setSmsNotifications(event.target.checked)
                }
              />
              SMS notifications
            </label>
            <label>
              <input
                type="checkbox"
                checked={pushNotifications}
                onChange={(event) =>
                  setPushNotifications(event.target.checked)
                }
              />
              Push notifications
            </label>
            <label className="notification-phone">
              <span>SMS phone number</span>
              <input
                type="tel"
                value={notificationPhone}
                onChange={(event) =>
                  setNotificationPhone(event.target.value)
                }
                placeholder="+351..."
              />
            </label>
            <button type="submit">Save notification preferences</button>
            {notificationMessage && (
              <p className="notification-message">{notificationMessage}</p>
            )}
          </form>
          <div className="browser-push-controls">
            <button type="button" onClick={enableBrowserPush}>
              Enable browser push
            </button>
            <button type="button" onClick={disableBrowserPush}>
              Disable browser push
            </button>
            {browserPushMessage && <p>{browserPushMessage}</p>}
          </div>
          <div className="notification-feed" aria-live="polite">
            <h3>Live notification center</h3>
            {liveNotifications.length === 0 ? (
              <p>No notifications yet.</p>
            ) : (
              liveNotifications.map((notification) => (
                <article className="notification-feed-item" key={notification.id}>
                  <strong>{notification.subject ?? notification.eventType}</strong>
                  <p>{notification.body}</p>
                  <span>
                    {notification.channel} · {notification.status}
                  </span>
                </article>
              ))
            )}
          </div>
        </section>

        <section className="account-section">
          <div className="account-section-heading">
            <div>
              <p className="eyebrow">Your itinerary</p>
              <h2>Upcoming trips</h2>
            </div>
            <span>{upcomingTrips.length} trip{upcomingTrips.length === 1 ? "" : "s"}</span>
          </div>
          {upcomingTrips.length > 0 ? (
            <div className="trip-grid">
              {upcomingTrips.map((trip) => (
                <article className="trip-card" key={trip.key}>
                  <p>{trip.kind} · {trip.location}</p>
                  <h3>{trip.title}</h3>
                  <div>
                    <span>{formatDate(trip.start)}</span>
                    <span>→</span>
                    <span>{formatDate(trip.end)}</span>
                  </div>
                  <span>{trip.details}</span>
                  <strong>{new Intl.NumberFormat(undefined, { style: "currency", currency: trip.currency }).format(trip.total)}</strong>
                  <Link href={trip.href}>View itinerary</Link>
                </article>
              ))}
            </div>
          ) : (
            <div className="account-empty">
              <h3>No upcoming trips</h3>
              <p>Search stays or flights to begin your next itinerary.</p>
              <Link href="/stays">Explore stays</Link>
            </div>
          )}
        </section>

        <section className="account-section">
          <div className="account-section-heading">
            <div>
              <p className="eyebrow">Saved for later</p>
              <h2>Favorite properties</h2>
            </div>
            <span>{favorites.length} saved</span>
          </div>
          {favorites.length > 0 ? (
            <div className="favorite-grid">
              {favorites.map((slug) => {
                const stay = getStayBySlug(slug);
                if (!stay) return null;
                return (
                  <article className="favorite-card" key={slug}>
                    <div
                      className="favorite-photo"
                      style={{ backgroundColor: stay.color }}
                    >
                      <span>{stay.type}</span>
                    </div>
                    <div>
                      <p>{stay.location}</p>
                      <h3>{stay.name}</h3>
                      <span>★ {stay.rating} · ${stay.price} / night</span>
                      <div>
                        <Link href={`/stays/${stay.slug}`}>View stay</Link>
                        <button
                          type="button"
                          onClick={() => removeFavorite(stay.slug)}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="account-empty">
              <h3>No favorites yet</h3>
              <p>Save a property from its detail page to see it here.</p>
            </div>
          )}
        </section>

        <section className="account-section">
          <div className="account-section-heading">
            <div>
              <p className="eyebrow">Pick up where you left off</p>
              <h2>Saved searches</h2>
            </div>
            <span>{savedSearches.length} saved</span>
          </div>
          {savedSearches.length > 0 ? (
            <div className="saved-search-grid">
              {savedSearches.map((search) => (
                <article className="saved-search-card" key={search.id}>
                  <p>{search.propertyType}</p>
                  <h3>{search.destination}</h3>
                  <span>
                    {formatDate(search.checkIn)} — {formatDate(search.checkOut)}
                  </span>
                  <span>
                    {search.guests} guests · {search.rooms} room
                    {search.rooms === 1 ? "" : "s"}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeSavedSearch(search.id)}
                  >
                    Remove search
                  </button>
                </article>
              ))}
            </div>
          ) : (
            <div className="account-empty">
              <h3>No saved searches</h3>
              <p>Save a stay search to return to it from your dashboard.</p>
            </div>
          )}
        </section>

        <section className="account-section">
          <div className="account-section-heading">
            <div>
              <p className="eyebrow">Picked for you</p>
              <h2>Recommended stays</h2>
            </div>
            <span>{recommendations.length} suggestions</span>
          </div>
          <p className="recommendation-context">
            Suggestions are based on your saved searches, favorite properties,
            and confirmed stays. Prices and availability are checked when you
            open a property.
          </p>
          {recommendations.length > 0 ? (
            <div className="favorite-grid">
              {recommendations.map(({ stay, reason }) => (
                <article
                  className="favorite-card recommendation-card"
                  key={stay.slug}
                >
                  <div
                    className="favorite-photo"
                    style={{ backgroundColor: stay.color }}
                  >
                    <span>{stay.type}</span>
                  </div>
                  <div>
                    <p>{stay.location}</p>
                    <h3>{stay.name}</h3>
                    <span>
                      ★ {stay.rating} · ${stay.price} / night
                    </span>
                    <span className="recommendation-reason">{reason}</span>
                    <Link href={`/stays/${stay.slug}`}>Explore stay</Link>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="account-empty">
              <h3>We’ve shown you every stay in this collection</h3>
              <p>Explore the stays page to find another destination.</p>
              <Link href="/stays">Explore stays</Link>
            </div>
          )}
        </section>

        <TravelAlertCenter />

        {tripHistory.length > 0 && (
          <section className="account-section">
            <div className="account-section-heading">
              <div>
                <p className="eyebrow">Travel history</p>
                <h2>Past and cancelled trips</h2>
              </div>
              <span>{tripHistory.length} trip{tripHistory.length === 1 ? "" : "s"}</span>
            </div>
            <div className="history-list">
              {tripHistory.map((trip) => (
                <Link href={trip.href} key={trip.key}>
                  <span>{trip.title}</span>
                  <span>{formatDate(trip.date)}</span>
                  <strong>{trip.status}</strong>
                </Link>
              ))}
            </div>
          </section>
        )}

        <SupportCenter
          bookings={bookings.map(({ id, stayName, checkIn }) => ({
            id,
            stayName,
            checkIn,
          }))}
        />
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
