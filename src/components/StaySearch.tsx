"use client";

import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { LanguageSelector, useLocale } from "../lib/localization";
import {
  PropertyType,
  stayInventory,
} from "../data/stays";

type StaySearchMatch = {
  staySlug: string;
  checkIn: string;
  checkOut: string;
  offset: number;
  availableRooms: number;
  averageNightlyRate: number;
  nightlyRates: number[];
};

type SearchDetails = {
  destination: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  rooms: number;
  flexibleDates: boolean;
};

function getMapPosition(
  stay: (typeof stayInventory)[number],
  visibleStays: typeof stayInventory,
) {
  const west = -9.55;
  const east = -6.05;
  const south = 36.95;
  const north = 42.1;
  const nearbyStays = visibleStays.filter(
    (item) =>
      Math.abs(item.mapLatitude - stay.mapLatitude) < 0.15 &&
      Math.abs(item.mapLongitude - stay.mapLongitude) < 0.25,
  );
  const nearbyIndex = nearbyStays.findIndex((item) => item.slug === stay.slug);
  const horizontalOffset =
    (nearbyIndex - (nearbyStays.length - 1) / 2) * 66;
  return {
    left: `${13 + ((stay.mapLongitude - west) / (east - west)) * 72}%`,
    top: `${80 - ((stay.mapLatitude - south) / (north - south)) * 58}%`,
    transform: `translate(calc(-50% + ${horizontalOffset}px), -50%)`,
  };
}

function getStayHref(
  match: StaySearchMatch,
  guests: number,
  rooms: number,
) {
  const query = new URLSearchParams({
    checkIn: match.checkIn,
    checkOut: match.checkOut,
    guests: String(guests),
    rooms: String(rooms),
  });
  return `/stays/${match.staySlug}?${query.toString()}`;
}

function toLocalDateString(date: Date) {
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60 * 1000)
    .toISOString()
    .split("T")[0];
}

function nextDate(value: string) {
  const date = new Date(`${value}T00:00:00`);
  date.setDate(date.getDate() + 1);
  return toLocalDateString(date);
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
  const { text } = useLocale();
  const [destination, setDestination] = useState("Lisbon");
  const [checkIn, setCheckIn] = useState("");
  const [checkOut, setCheckOut] = useState("");
  const [today, setToday] = useState("");
  const [guests, setGuests] = useState(2);
  const [rooms, setRooms] = useState(1);
  const [propertyType, setPropertyType] = useState<PropertyType | "All">("All");
  const [searchDetails, setSearchDetails] = useState<SearchDetails>({
    destination: "Lisbon",
    checkIn: "",
    checkOut: "",
    guests: 2,
    rooms: 1,
    flexibleDates: false,
  });
  const [searchMatches, setSearchMatches] = useState<StaySearchMatch[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [selectedMapStaySlug, setSelectedMapStaySlug] = useState("");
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
    const matchesBySlug = new Map(
      searchMatches.map((match) => [match.staySlug, match]),
    );
    const filtered = stayInventory.filter((stay) => {
      const match = matchesBySlug.get(stay.slug);
      if (!match) return false;
      const matchesType =
        propertyType === "All" || stay.type === propertyType;
      const matchesPrice = Math.max(...match.nightlyRates) <= maxPrice;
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
      if (sortBy === "price") {
        const firstRate =
          matchesBySlug.get(first.slug)?.averageNightlyRate ?? first.price;
        const secondRate =
          matchesBySlug.get(second.slug)?.averageNightlyRate ?? second.price;
        return firstRate - secondRate;
      }
      if (sortBy === "rating") return second.rating - first.rating;
      return second.rating - first.rating;
    });
  }, [
    searchMatches,
    propertyType,
    maxPrice,
    minimumRating,
    selectedAmenities,
    freeCancellation,
    payLater,
    sortBy,
  ]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearchError("");
    setSearchMatches([]);
    setIsLoading(true);
    try {
      const response = await fetch("/api/stays/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          destination: destination.trim(),
          checkIn,
          checkOut,
          guests,
          rooms,
          propertyType,
          flexibleDates,
        }),
      });
      const result = (await response.json()) as {
        matches?: StaySearchMatch[];
        error?: string;
      };
      if (!response.ok || !Array.isArray(result.matches)) {
        setHasSearched(false);
        setSearchError(result.error ?? "Stay availability could not be searched.");
        return;
      }

      setSearchDetails({
        destination: destination.trim() || "Anywhere",
        checkIn,
        checkOut,
        guests,
        rooms,
        flexibleDates,
      });
      setSearchMatches(result.matches);
      setHasSearched(true);
      setSelectedMapStaySlug("");
    } catch {
      setHasSearched(false);
      setSearchError("The stay search service is unavailable. Please try again.");
    } finally {
      setIsLoading(false);
      document
        .querySelector("#stay-results")
        ?.scrollIntoView({ behavior: "smooth" });
    }
  }

  function handleCheckIn(event: ChangeEvent<HTMLInputElement>) {
    const value = event.target.value;
    setCheckIn(value);
    if (checkOut <= value) setCheckOut(nextDate(value));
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
          <a href="/">{text.flights}</a>
          <a href="/stays">{text.stays}</a>
          <Link href="/trips">{text.trip}</Link>
          <Link href="/partners">{text.partners}</Link>
          <Link href="/travel-documents">Travel documents</Link>
          <Link href="/experiences">Experiences</Link>
          <Link href="/corporate">Corporate travel</Link>
          <Link href="/travel-protection">Travel protection</Link>
          <a href="#stay-results">Explore</a>
        </nav>
        <Link className="account-button" href="/account">
          {text.account}
        </Link>
        <LanguageSelector />
      </header>

      <main>
        <section className="stay-hero">
          <div className="stay-hero-copy">
            <p className="eyebrow">{text.stayEyebrow}</p>
            <h1>{text.stayTitle}</h1>
            <p>{text.stayIntro}</p>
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
                    min={checkIn ? nextDate(checkIn) : today}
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
                    <option value="All">All</option>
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
              <button
                className="search-button"
                type="submit"
                disabled={isLoading}
              >
                {isLoading ? text.searching : text.staySearch}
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
                {searchDetails.checkIn && searchDetails.checkOut
                  ? `${searchDetails.checkIn} to ${searchDetails.checkOut} · `
                  : ""}
                {searchDetails.guests} guest
                {searchDetails.guests === 1 ? "" : "s"} · {searchDetails.rooms}{" "}
                room{searchDetails.rooms === 1 ? "" : "s"}
                {searchDetails.flexibleDates ? " · Flexible dates" : ""}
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
                  type="number"
                  min="0"
                  max="100000"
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
              {!isLoading && searchError && (
                <div className="empty-state" role="alert">
                  <h3>Search unavailable</h3>
                  <p>{searchError}</p>
                </div>
              )}
              {!isLoading && !searchError && !hasSearched && (
                <div className="empty-state">
                  <h3>Ready to explore?</h3>
                  <p>
                    Choose your dates and search to see stays with available
                    rooms.
                  </p>
                </div>
              )}
              {!isLoading && view === "list" && visibleStays.length > 0 && (
                <div className="stay-list">
                  {visibleStays.map((stay) => {
                    const match = searchMatches.find(
                      (item) => item.staySlug === stay.slug,
                    );
                    if (!match) return null;
                    return (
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
                            {stay.type} · Up to {stay.capacity} guests ·{" "}
                            {match.availableRooms} available room
                            {match.availableRooms === 1 ? "" : "s"}
                          </p>
                          <p>
                            {match.checkIn} to {match.checkOut}
                            {match.offset !== 0
                              ? ` · ${match.offset > 0 ? "+" : ""}${match.offset} days`
                              : ""}
                          </p>
                          <div className="amenity-tags">
                            {stay.amenities.slice(0, 3).map((amenity) => (
                              <span key={amenity}>{amenity}</span>
                            ))}
                          </div>
                          <div className="stay-card-bottom">
                            <span className="rating">★ {stay.rating}</span>
                            <span>
                              <strong>
                                ${match.averageNightlyRate.toFixed(2)}
                              </strong>{" "}
                              avg / night
                            </span>
                          </div>
                          <Link
                            className="stay-card-link"
                            href={getStayHref(
                              match,
                              searchDetails.guests,
                              searchDetails.rooms,
                            )}
                          >
                            View stay
                          </Link>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
              {!isLoading && view === "map" && visibleStays.length > 0 && (
                <>
                  <div
                    className="stay-map"
                    role="group"
                    aria-label={`Approximate locations of available stays in ${searchDetails.destination}`}
                  >
                    <div className="map-label">
                      Approximate regions · {searchDetails.destination}
                    </div>
                    {visibleStays.map((stay) => {
                      const match = searchMatches.find(
                        (item) => item.staySlug === stay.slug,
                      );
                      if (!match) return null;
                      const position = getMapPosition(stay, visibleStays);
                      return (
                        <button
                          className={`map-pin${selectedMapStaySlug === stay.slug ? " is-selected" : ""}`}
                          style={position}
                          type="button"
                          key={stay.slug}
                          aria-pressed={selectedMapStaySlug === stay.slug}
                          aria-label={`${stay.name}: average $${match.averageNightlyRate.toFixed(2)} per night`}
                          onClick={() => setSelectedMapStaySlug(stay.slug)}
                        >
                          ${match.averageNightlyRate.toFixed(2)}
                        </button>
                      );
                    })}
                  </div>
                  {(() => {
                    const stay = visibleStays.find(
                      (item) => item.slug === selectedMapStaySlug,
                    );
                    const match = searchMatches.find(
                      (item) => item.staySlug === selectedMapStaySlug,
                    );
                    if (!stay || !match) return null;
                    return (
                      <article className="map-stay-preview">
                        <div>
                          <p className="stay-location">{stay.location}</p>
                          <h3>{stay.name}</h3>
                          <p>
                            ${match.averageNightlyRate.toFixed(2)} avg / night ·{" "}
                            {match.availableRooms}{" "}
                            available room{match.availableRooms === 1 ? "" : "s"}
                          </p>
                        </div>
                        <Link
                          className="stay-card-link"
                          href={getStayHref(
                            match,
                            searchDetails.guests,
                            searchDetails.rooms,
                          )}
                        >
                          View stay
                        </Link>
                      </article>
                    );
                  })()}
                </>
              )}
              {!isLoading && hasSearched && !searchError && visibleStays.length === 0 && (
                <div className="empty-state">
                  <h3>
                    {searchMatches.length === 0
                      ? "No stays are available for this search"
                      : "No stays match these filters"}
                  </h3>
                  <p>
                    {searchMatches.length === 0
                      ? "Try different dates, a nearby destination, or choose Anywhere."
                      : "Try raising the price limit or clearing a filter."}
                  </p>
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
