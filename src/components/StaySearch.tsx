"use client";

import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  PropertyType,
  stayInventory,
} from "../data/stays";

function toLocalDateString(date: Date) {
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60 * 1000)
    .toISOString()
    .split("T")[0];
}

function getDefaultDates() {
  const today = new Date();
  const checkIn = new Date(today);
  const checkOut = new Date(today);
  checkIn.setDate(today.getDate() + 30);
  checkOut.setDate(today.getDate() + 35);
  return {
    today: toLocalDateString(today),
    checkIn: toLocalDateString(checkIn),
    checkOut: toLocalDateString(checkOut),
  };
}

export default function StaySearch() {
  const [destination, setDestination] = useState("Lisbon");
  const [checkIn, setCheckIn] = useState("");
  const [checkOut, setCheckOut] = useState("");
  const [today, setToday] = useState("");
  const [guests, setGuests] = useState(2);
  const [rooms, setRooms] = useState(1);
  const [propertyType, setPropertyType] = useState<PropertyType | "All">("All");
  const [searchDetails, setSearchDetails] = useState({
    destination: "Lisbon",
    guests: 2,
    rooms: 1,
  });
  const [view, setView] = useState<"list" | "map">("list");
  const [sortBy, setSortBy] = useState("recommended");
  const [maxPrice, setMaxPrice] = useState(300);
  const [minimumRating, setMinimumRating] = useState(0);
  const [selectedAmenities, setSelectedAmenities] = useState<string[]>([]);
  const [freeCancellation, setFreeCancellation] = useState(false);
  const [payLater, setPayLater] = useState(false);
  const [flexibleDates, setFlexibleDates] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");

  useEffect(() => {
    const dates = getDefaultDates();
    setToday(dates.today);
    setCheckIn(dates.checkIn);
    setCheckOut(dates.checkOut);
  }, []);

  const visibleStays = useMemo(() => {
    const filtered = stayInventory.filter((stay) => {
      const matchesType =
        propertyType === "All" || stay.type === propertyType;
      const matchesPrice = stay.price <= maxPrice;
      const matchesRating = stay.rating >= minimumRating;
      const matchesAmenities =
        selectedAmenities.length === 0 ||
        selectedAmenities.every((amenity) =>
          stay.amenities.includes(amenity),
        );
      const matchesCancellation =
        !freeCancellation || stay.freeCancellation;
      const matchesPayLater = !payLater || stay.payLater;
      return (
        matchesType &&
        matchesPrice &&
        matchesRating &&
        matchesAmenities &&
        matchesCancellation &&
        matchesPayLater
      );
    });

    return [...filtered].sort((first, second) => {
      if (sortBy === "price") return first.price - second.price;
      if (sortBy === "rating") return second.rating - first.rating;
      return second.rating - first.rating;
    });
  }, [
    propertyType,
    maxPrice,
    minimumRating,
    selectedAmenities,
    freeCancellation,
    payLater,
    sortBy,
  ]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearchDetails({
      destination: destination.trim() || "Anywhere",
      guests,
      rooms,
    });
    setIsLoading(true);
    window.setTimeout(() => {
      setIsLoading(false);
      document
        .querySelector("#stay-results")
        ?.scrollIntoView({ behavior: "smooth" });
    }, 650);
  }

  function handleCheckIn(event: ChangeEvent<HTMLInputElement>) {
    const value = event.target.value;
    setCheckIn(value);
    if (checkOut < value) setCheckOut(value);
  }

  function toggleAmenity(amenity: string) {
    setSelectedAmenities((current) =>
      current.includes(amenity)
        ? current.filter((item) => item !== amenity)
        : [...current, amenity],
    );
  }

  function clearFilters() {
    setPropertyType("All");
    setMaxPrice(300);
    setMinimumRating(0);
    setSelectedAmenities([]);
    setFreeCancellation(false);
    setPayLater(false);
  }

  async function saveSearch() {
    setSaveMessage("");
    try {
      const response = await fetch("/api/account/saved-searches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          destination: destination.trim() || "Anywhere",
          checkIn,
          checkOut,
          guests,
          rooms,
          propertyType,
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (response.status === 401) {
        window.location.href = "/login";
        return;
      }
      if (!response.ok) {
        setSaveMessage(result.error ?? "Search could not be saved.");
        return;
      }
      setSaveMessage("Search saved to your account.");
    } catch {
      setSaveMessage("The account service is unavailable.");
    }
  }

  return (
    <>
      <header className="site-header">
        <a className="brand" href="/" aria-label="Roamora home">
          <span className="brand-mark">R</span>
          <span>ROAMORA</span>
        </a>
        <nav aria-label="Main navigation">
          <a href="/">Flights</a>
          <a href="/stays">Stays</a>
          <a href="#stay-results">Explore</a>
        </nav>
        <Link className="account-button" href="/account">
          My account
        </Link>
      </header>

      <main>
        <section className="stay-hero">
          <div className="stay-hero-copy">
            <p className="eyebrow">Stay somewhere memorable</p>
            <h1>Find a place that feels right.</h1>
            <p>
              Search hotels, apartments, villas, cabins, and homes in one place.
            </p>
          </div>

          <div className="stay-search-panel">
            <div className="discovery-actions">
              <button
                className={flexibleDates ? "is-active" : ""}
                type="button"
                onClick={() => setFlexibleDates((current) => !current)}
              >
                Flexible dates
              </button>
              <button
                type="button"
                onClick={() => setDestination("Anywhere")}
              >
                Explore Anywhere
              </button>
              <button type="button" onClick={saveSearch}>
                Save this search
              </button>
            </div>
            {saveMessage && (
              <p className="search-save-message">{saveMessage}</p>
            )}
            <form onSubmit={handleSubmit}>
              <div className="stay-search-grid">
                <label className="field">
                  <span>Where</span>
                  <input
                    value={destination}
                    onChange={(event) => setDestination(event.target.value)}
                    placeholder="Destination"
                    required
                  />
                </label>
                <label className="field">
                  <span>Check-in</span>
                  <input
                    type="date"
                    value={checkIn}
                    min={today}
                    onChange={handleCheckIn}
                    required
                  />
                </label>
                <label className="field">
                  <span>Check-out</span>
                  <input
                    type="date"
                    value={checkOut}
                    min={checkIn}
                    onChange={(event) => setCheckOut(event.target.value)}
                    required
                  />
                </label>
                <label className="field">
                  <span>Guests</span>
                  <select
                    value={guests}
                    onChange={(event) => setGuests(Number(event.target.value))}
                  >
                    {[1, 2, 3, 4, 5, 6].map((count) => (
                      <option value={count} key={count}>
                        {count} guest{count === 1 ? "" : "s"}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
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
                <label className="field">
                  <span>Property type</span>
                  <select
                    value={propertyType}
                    onChange={(event) =>
                      setPropertyType(
                        event.target.value as PropertyType | "All",
                      )
                    }
                  >
                    <option>All</option>
                    {[
                      "Hotel",
                      "Apartment",
                      "Villa",
                      "House",
                      "Cabin",
                      "Room",
                    ].map((type) => (
                      <option key={type}>{type}</option>
                    ))}
                  </select>
                </label>
              </div>
              <button className="search-button" type="submit">
                Search stays
              </button>
            </form>
          </div>
        </section>

        <section className="stay-results" id="stay-results" aria-live="polite">
          <div className="stay-results-heading">
            <div>
              <p className="eyebrow">Places to stay</p>
              <h2>{searchDetails.destination}</h2>
              <p>
                {searchDetails.guests} guest
                {searchDetails.guests === 1 ? "" : "s"} · {searchDetails.rooms}{" "}
                room{searchDetails.rooms === 1 ? "" : "s"}
                {flexibleDates ? " · Flexible dates" : ""}
              </p>
            </div>
            <div className="results-controls">
              <div className="view-toggle" aria-label="Results view">
                <button
                  className={view === "list" ? "is-active" : ""}
                  type="button"
                  onClick={() => setView("list")}
                >
                  List
                </button>
                <button
                  className={view === "map" ? "is-active" : ""}
                  type="button"
                  onClick={() => setView("map")}
                >
                  Map
                </button>
              </div>
              <label className="sort-field">
                <span>Sort by</span>
                <select
                  value={sortBy}
                  onChange={(event) => setSortBy(event.target.value)}
                >
                  <option value="recommended">Recommended</option>
                  <option value="price">Lowest price</option>
                  <option value="rating">Highest rating</option>
                </select>
              </label>
            </div>
          </div>

          <div className="stay-layout">
            <aside className="stay-filters" aria-label="Stay filters">
              <div className="filter-heading">
                <h3>Filters</h3>
                <button type="button" onClick={clearFilters}>
                  Clear all
                </button>
              </div>
              <label className="range-filter">
                <span>Maximum nightly price: ${maxPrice}</span>
                <input
                  type="range"
                  min="80"
                  max="300"
                  step="10"
                  value={maxPrice}
                  onChange={(event) => setMaxPrice(Number(event.target.value))}
                />
              </label>
              <label className="field">
                <span>Minimum rating</span>
                <select
                  value={minimumRating}
                  onChange={(event) =>
                    setMinimumRating(Number(event.target.value))
                  }
                >
                  <option value="0">Any rating</option>
                  <option value="4.5">4.5 and up</option>
                  <option value="4.7">4.7 and up</option>
                  <option value="4.8">4.8 and up</option>
                </select>
              </label>
              <fieldset>
                <legend>Amenities</legend>
                {["Wi-Fi", "Breakfast", "Pool", "Kitchen", "Parking"].map(
                  (amenity) => (
                    <label key={amenity}>
                      <input
                        type="checkbox"
                        checked={selectedAmenities.includes(amenity)}
                        onChange={() => toggleAmenity(amenity)}
                      />
                      {amenity}
                    </label>
                  ),
                )}
              </fieldset>
              <fieldset>
                <legend>Booking options</legend>
                <label>
                  <input
                    type="checkbox"
                    checked={freeCancellation}
                    onChange={(event) =>
                      setFreeCancellation(event.target.checked)
                    }
                  />
                  Free cancellation
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={payLater}
                    onChange={(event) => setPayLater(event.target.checked)}
                  />
                  Pay later
                </label>
              </fieldset>
            </aside>

            <div>
              {isLoading && (
                <div className="loading-state">
                  <span className="spinner" aria-hidden="true" />
                  <p>Searching available stays...</p>
                </div>
              )}
              {!isLoading && view === "list" && visibleStays.length > 0 && (
                <div className="stay-list">
                  {visibleStays.map((stay) => (
                    <article className="stay-card" key={stay.name}>
                      <div
                        className="stay-photo"
                        style={{ backgroundColor: stay.color }}
                        aria-label={`${stay.name} property preview`}
                      >
                        <span>{stay.type}</span>
                      </div>
                      <div className="stay-card-copy">
                        <p className="stay-location">{stay.location}</p>
                        <h3>{stay.name}</h3>
                        <p>
                          {stay.type} · Up to {stay.capacity} guests
                        </p>
                        <div className="amenity-tags">
                          {stay.amenities.slice(0, 3).map((amenity) => (
                            <span key={amenity}>{amenity}</span>
                          ))}
                        </div>
                        <div className="stay-card-bottom">
                          <span className="rating">★ {stay.rating}</span>
                          <span>
                            <strong>${stay.price}</strong> / night
                          </span>
                        </div>
                        <Link
                          className="stay-card-link"
                          href={`/stays/${stay.slug}`}
                        >
                          View stay
                        </Link>
                      </div>
                    </article>
                  ))}
                </div>
              )}
              {!isLoading && view === "map" && (
                <div className="mock-map">
                  <div className="map-label">Explore {searchDetails.destination}</div>
                  {visibleStays.map((stay, index) => (
                    <button
                      className={`map-pin pin-${index + 1}`}
                      type="button"
                      key={stay.name}
                      onClick={() =>
                        window.alert(`${stay.name} · $${stay.price} / night`)
                      }
                    >
                      ${stay.price}
                    </button>
                  ))}
                </div>
              )}
              {!isLoading && visibleStays.length === 0 && (
                <div className="empty-state">
                  <h3>No stays match these filters</h3>
                  <p>Try raising the price limit or clearing a filter.</p>
                </div>
              )}
            </div>
          </div>
        </section>
      </main>

      <footer>
        <a className="brand footer-brand" href="/">
          <span className="brand-mark">R</span>
          <span>ROAMORA</span>
        </a>
        <p>Travel well. Travel with confidence.</p>
        <p>© 2026 Roamora</p>
      </footer>
    </>
  );
}
