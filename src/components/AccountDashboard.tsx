"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { SavedSearch } from "../lib/accountStore";
import type { Booking } from "../lib/bookingStore";
import { getStayBySlug } from "../data/stays";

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
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00Z`));
}

export default function AccountDashboard({
  account,
  bookings,
}: AccountDashboardProps) {
  const router = useRouter();
  const [favorites, setFavorites] = useState(account.favorites);
  const [savedSearches, setSavedSearches] = useState(account.savedSearches);
  const [error, setError] = useState("");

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
        </section>

        {error && <p className="account-error">{error}</p>}

        <section className="account-section">
          <div className="account-section-heading">
            <div>
              <p className="eyebrow">Your itinerary</p>
              <h2>Upcoming trips</h2>
            </div>
            <span>{upcoming.length} booking{upcoming.length === 1 ? "" : "s"}</span>
          </div>
          {upcoming.length > 0 ? (
            <div className="trip-grid">
              {upcoming.map((booking) => (
                <article className="trip-card" key={booking.id}>
                  <p>{booking.stayLocation}</p>
                  <h3>{booking.stayName}</h3>
                  <div>
                    <span>{formatDate(booking.checkIn)}</span>
                    <span>→</span>
                    <span>{formatDate(booking.checkOut)}</span>
                  </div>
                  <span>
                    {booking.nights} nights · {booking.guests} guests
                  </span>
                  <Link href={`/bookings/${booking.id}`}>View itinerary</Link>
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

        {past.length > 0 && (
          <section className="account-section">
            <div className="account-section-heading">
              <div>
                <p className="eyebrow">Travel history</p>
                <h2>Past and cancelled trips</h2>
              </div>
              <span>{past.length} trip{past.length === 1 ? "" : "s"}</span>
            </div>
            <div className="history-list">
              {past.map((booking) => (
                <Link href={`/bookings/${booking.id}`} key={booking.id}>
                  <span>{booking.stayName}</span>
                  <span>{formatDate(booking.checkIn)}</span>
                  <strong>{booking.status}</strong>
                </Link>
              ))}
            </div>
          </section>
        )}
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
