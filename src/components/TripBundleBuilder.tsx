"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import AirportLocationInput from "./AirportLocationInput";
import FlightBookingCheckout from "./FlightBookingCheckout";
import { stayInventory } from "../data/stays";
import { calculateStayPrice } from "../lib/stayPricing";
import type { FlightLocation, FlightOffer } from "../types/flights";

type TripType = "one-way" | "round-trip";

type StaySearchMatch = {
  staySlug: string;
  checkIn: string;
  checkOut: string;
  offset: number;
  availableRooms: number;
  averageNightlyRate: number;
  nightlyRates: number[];
};

function localDateString(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 10);
}

function shiftDate(value: string, days: number) {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function getDefaultDates() {
  const today = new Date();
  const departure = new Date(today);
  departure.setDate(today.getDate() + 30);
  const returning = new Date(departure);
  returning.setDate(departure.getDate() + 5);
  return {
    today: localDateString(today),
    departure: localDateString(departure),
    returning: localDateString(returning),
  };
}

function nightsBetween(checkIn: string, checkOut: string) {
  return (
    (new Date(`${checkOut}T00:00:00Z`).getTime() -
      new Date(`${checkIn}T00:00:00Z`).getTime()) /
    86_400_000
  );
}

function formatPrice(value: number, currency: string) {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
  }).format(value);
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00Z`));
}

function formatDuration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return `${hours}h ${remainingMinutes}m`;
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

export default function TripBundleBuilder() {
  const [originText, setOriginText] = useState("");
  const [originLocation, setOriginLocation] =
    useState<FlightLocation | null>(null);
  const [destinationText, setDestinationText] = useState("");
  const [destinationLocation, setDestinationLocation] =
    useState<FlightLocation | null>(null);
  const [stayDestination, setStayDestination] = useState("");
  const [tripType, setTripType] = useState<TripType>("round-trip");
  const [departureDate, setDepartureDate] = useState("");
  const [returnDate, setReturnDate] = useState("");
  const [checkIn, setCheckIn] = useState("");
  const [checkOut, setCheckOut] = useState("");
  const [today, setToday] = useState("");
  const [travelers, setTravelers] = useState(1);
  const [guests, setGuests] = useState(2);
  const [rooms, setRooms] = useState(1);
  const [cabin, setCabin] = useState("Economy");
  const [flights, setFlights] = useState<FlightOffer[]>([]);
  const [stayMatches, setStayMatches] = useState<StaySearchMatch[]>([]);
  const [searchMode, setSearchMode] = useState<"test" | "production" | null>(
    null,
  );
  const [selectedFlight, setSelectedFlight] = useState<FlightOffer | null>(
    null,
  );
  const [selectedStaySlug, setSelectedStaySlug] = useState("");
  const [isFlightCheckoutOpen, setIsFlightCheckoutOpen] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [searchError, setSearchError] = useState("");

  useEffect(() => {
    const dates = getDefaultDates();
    setToday(dates.today);
    setDepartureDate(dates.departure);
    setReturnDate(dates.returning);
    setCheckIn(dates.departure);
    setCheckOut(dates.returning);
  }, []);

  const availableStays = useMemo(
    () =>
      stayMatches
        .flatMap((match) => {
          const stay = stayInventory.find(
            (item) => item.slug === match.staySlug,
          );
          if (!stay || match.availableRooms < rooms) return [];
          const price = calculateStayPrice({
            stay,
            nights: nightsBetween(match.checkIn, match.checkOut),
            rooms,
            currency: "USD",
            nightlyRates: match.nightlyRates,
          }).total;
          return [{ stay, match, price }];
        })
        .sort((first, second) => first.price - second.price),
    [stayMatches, rooms],
  );

  const selectedStay = availableStays.find(
    (item) => item.stay.slug === selectedStaySlug,
  );
  const bundleTotal =
    selectedFlight && selectedStay
      ? selectedFlight.price + selectedStay.price
      : undefined;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearchError("");
    setFlights([]);
    setStayMatches([]);
    setSelectedFlight(null);
    setSelectedStaySlug("");
    setIsFlightCheckoutOpen(false);
    setHasSearched(false);
    setIsLoading(true);

    if (
      !originLocation ||
      !destinationLocation ||
      !stayDestination.trim()
    ) {
      setSearchError(
        "Choose flight locations and enter a destination for your stay.",
      );
      setIsLoading(false);
      return;
    }
    if (
      tripType === "round-trip" &&
      (!returnDate || returnDate <= departureDate)
    ) {
      setSearchError("The return date must be after the departure date.");
      setIsLoading(false);
      return;
    }

    const flightRequest = {
      originCode: originLocation.code,
      originCityCode: originLocation.cityCode,
      destinationCode: destinationLocation.code,
      destinationCityCode: destinationLocation.cityCode,
      departureDate,
      ...(tripType === "round-trip" ? { returnDate } : {}),
      travelers,
      cabin,
      tripType,
      flexibleDates: false,
      includeNearbyAirports: false,
      currency: "USD",
    };
    const stayRequest = {
      destination: stayDestination.trim(),
      checkIn,
      checkOut,
      guests,
      rooms,
      propertyType: "All",
      flexibleDates: false,
    };

    try {
      const [flightResponse, stayResponse] = await Promise.all([
        fetch("/api/flights/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(flightRequest),
        }),
        fetch("/api/stays/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(stayRequest),
        }),
      ]);
      const [flightResult, stayResult] = await Promise.all([
        flightResponse.json() as Promise<{
          flights?: FlightOffer[];
          error?: string;
          searchMode?: "test" | "production";
        }>,
        stayResponse.json() as Promise<{
          matches?: StaySearchMatch[];
          error?: string;
        }>,
      ]);
      if (!flightResponse.ok || !Array.isArray(flightResult.flights)) {
        throw new Error(
          flightResult.error ?? "Flight offers could not be searched.",
        );
      }
      if (!stayResponse.ok || !Array.isArray(stayResult.matches)) {
        throw new Error(
          stayResult.error ?? "Stay availability could not be searched.",
        );
      }
      if (flightResult.flights.some((flight) => flight.currency !== "USD")) {
        throw new Error(
          "The flight provider returned a fare in an unexpected currency. Please search again.",
        );
      }

      setFlights(flightResult.flights);
      setStayMatches(stayResult.matches);
      setSearchMode(flightResult.searchMode ?? "test");
      setHasSearched(true);
      document
        .querySelector("#trip-results")
        ?.scrollIntoView({ behavior: "smooth" });
    } catch (error) {
      setHasSearched(false);
      setSearchError(
        error instanceof Error
          ? error.message
          : "The trip quote could not be created.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  function handleDepartureChange(value: string) {
    setDepartureDate(value);
    if (checkIn < value) setCheckIn(value);
    if (tripType === "round-trip" && returnDate <= value) {
      const nextReturn = shiftDate(value, 1);
      setReturnDate(nextReturn);
      if (checkOut <= value) setCheckOut(nextReturn);
    }
  }

  function handleReturnChange(value: string) {
    setReturnDate(value);
    if (checkOut > value) setCheckOut(value);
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
          <Link href="/trips" aria-current="page">
            Build a trip
          </Link>
          <Link href="/trips/planner">AI trip planner</Link>
        </nav>
        <Link className="account-button" href="/account">
          My account
        </Link>
      </header>

      <main className="trip-builder-page">
        <div className="trip-builder-intro">
          <p className="eyebrow">Plan it together</p>
          <h1>Build a flight + stay trip</h1>
          <p>
            Compare available flights and stays for one itinerary, then book
            each separately.
          </p>
        </div>

        <form
          className="search-panel trip-builder-panel"
          onSubmit={handleSubmit}
        >
          <div className="trip-builder-form-grid">
            <AirportLocationInput
              id="bundle-origin"
              label="Flying from"
              value={originText}
              selectedLocation={originLocation}
              onValueChange={(value) => {
                setOriginText(value);
                setOriginLocation(null);
              }}
              onSelect={(location) => {
                setOriginLocation(location);
                setOriginText(`${location.detailedName} (${location.code})`);
              }}
            />
            <AirportLocationInput
              id="bundle-destination"
              label="Flying to"
              value={destinationText}
              selectedLocation={destinationLocation}
              onValueChange={(value) => {
                setDestinationText(value);
                setDestinationLocation(null);
              }}
              onSelect={(location) => {
                setDestinationLocation(location);
                setDestinationText(
                  `${location.detailedName} (${location.code})`,
                );
                setStayDestination(location.cityName || location.name);
              }}
            />
            <label className="field">
              <span>Trip type</span>
              <select
                value={tripType}
                onChange={(event) => {
                  if (
                    event.target.value === "one-way" ||
                    event.target.value === "round-trip"
                  ) {
                    setTripType(event.target.value);
                  }
                }}
              >
                <option value="round-trip">Round trip</option>
                <option value="one-way">One way</option>
              </select>
            </label>
            <label className="field">
              <span>Depart</span>
              <input
                type="date"
                value={departureDate}
                min={today}
                onChange={(event) => handleDepartureChange(event.target.value)}
                required
              />
            </label>
            {tripType === "round-trip" && (
              <label className="field">
                <span>Return</span>
                <input
                  type="date"
                  value={returnDate}
                  min={departureDate ? shiftDate(departureDate, 1) : today}
                  onChange={(event) => handleReturnChange(event.target.value)}
                  required
                />
              </label>
            )}
            <label className="field">
              <span>Travelers</span>
              <select
                value={travelers}
                onChange={(event) => setTravelers(Number(event.target.value))}
              >
                {[1, 2, 3, 4, 5, 6].map((count) => (
                  <option key={count} value={count}>
                    {count} traveler{count === 1 ? "" : "s"}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Cabin</span>
              <select
                value={cabin}
                onChange={(event) => setCabin(event.target.value)}
              >
                <option>Economy</option>
                <option>Premium economy</option>
                <option>Business</option>
                <option>First</option>
              </select>
            </label>
            <label className="field">
              <span>Stay destination</span>
              <input
                value={stayDestination}
                maxLength={100}
                onChange={(event) => setStayDestination(event.target.value)}
                placeholder="City or destination"
                required
              />
            </label>
            <label className="field">
              <span>Check-in</span>
              <input
                type="date"
                value={checkIn}
                min={today}
                onChange={(event) => {
                  const value = event.target.value;
                  setCheckIn(value);
                  if (checkOut <= value) setCheckOut(shiftDate(value, 1));
                }}
                required
              />
            </label>
            <label className="field">
              <span>Check-out</span>
              <input
                type="date"
                value={checkOut}
                min={checkIn ? shiftDate(checkIn, 1) : today}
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
                  <option key={count} value={count}>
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
                  <option key={count} value={count}>
                    {count} room{count === 1 ? "" : "s"}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="trip-builder-disclaimer">
            Bundle estimates are shown in USD. Prices and availability are
            checked again when you book each item separately.
          </p>
          <button className="search-button" type="submit" disabled={isLoading}>
            {isLoading ? "Building your trip..." : "Compare trip options"}
          </button>
          {searchError && (
            <p className="checkout-error" role="alert">
              {searchError}
            </p>
          )}
        </form>

        {hasSearched && (
          <section
            className="trip-builder-results"
            id="trip-results"
            aria-live="polite"
          >
            <div className="trip-builder-results-main">
              <div className="trip-results-heading">
                <p className="eyebrow">
                  {searchMode === "production"
                    ? "Live flight offers"
                    : "Duffel test offers"}
                </p>
                <h2>
                  {destinationLocation?.cityName || destinationLocation?.name}{" "}
                  trip options
                </h2>
                <p>
                  Flight and stay results are independent offers. Selecting
                  them creates an estimate only.
                </p>
              </div>

              <div className="trip-option-columns">
                <section className="trip-option-list" aria-labelledby="flight-options-title">
                  <h3 id="flight-options-title">Choose a flight</h3>
                  {flights.length === 0 ? (
                    <p className="empty-state">
                      No flights were found for these dates.
                    </p>
                  ) : (
                    flights.slice(0, 8).map((flight) => {
                      const duration = flight.legs.reduce(
                        (total, leg) => total + leg.durationMinutes,
                        0,
                      );
                      const stops = flight.legs.reduce(
                        (total, leg) => total + leg.stops,
                        0,
                      );
                      const key = flight.bookingToken;
                      return (
                        <button
                          className={`trip-option${selectedFlight?.bookingToken === key ? " is-selected" : ""}`}
                          type="button"
                          key={key}
                          aria-pressed={selectedFlight?.bookingToken === key}
                          onClick={() => {
                            setSelectedFlight(flight);
                            setIsFlightCheckoutOpen(false);
                          }}
                        >
                          <span className="trip-option-heading">
                            <strong>{flight.airline}</strong>
                            <strong>{formatPrice(flight.price, flight.currency)}</strong>
                          </span>
                          <span>
                            {flight.legs
                              .map(
                                (leg) =>
                                  `${leg.originCode} → ${leg.destinationCode}`,
                              )
                              .join(" · ")}
                          </span>
                          <span className="trip-option-meta">
                            {formatDate(flight.legs[0].departureAt.slice(0, 10))}
                            {" · "}
                            {formatDuration(duration)}
                            {" · "}
                            {stops === 0
                              ? "Nonstop"
                              : `${stops} stop${stops === 1 ? "" : "s"}`}
                          </span>
                        </button>
                      );
                    })
                  )}
                </section>

                <section className="trip-option-list" aria-labelledby="stay-options-title">
                  <h3 id="stay-options-title">Choose a stay</h3>
                  {availableStays.length === 0 ? (
                    <p className="empty-state">
                      No stays with enough rooms were found for these dates.
                    </p>
                  ) : (
                    availableStays.slice(0, 8).map(({ stay, match, price }) => (
                      <button
                        className={`trip-option${selectedStaySlug === stay.slug ? " is-selected" : ""}`}
                        type="button"
                        key={stay.slug}
                        aria-pressed={selectedStaySlug === stay.slug}
                        onClick={() => setSelectedStaySlug(stay.slug)}
                      >
                        <span className="trip-option-heading">
                          <strong>{stay.name}</strong>
                          <strong>{formatPrice(price, "USD")}</strong>
                        </span>
                        <span>
                          {stay.location} · {stay.type} · {stay.rating.toFixed(1)}★
                        </span>
                        <span className="trip-option-meta">
                          {formatDate(match.checkIn)} – {formatDate(match.checkOut)}
                          {" · "}
                          {match.availableRooms} room
                          {match.availableRooms === 1 ? "" : "s"} available
                        </span>
                      </button>
                    ))
                  )}
                </section>
              </div>
            </div>

            <aside className="trip-bundle-summary" aria-label="Trip estimate">
              <p className="eyebrow">Trip estimate</p>
              <h3>Separate bookings</h3>
              {selectedFlight && selectedStay && bundleTotal !== undefined ? (
                <>
                  <div className="trip-summary-line">
                    <span>Flight</span>
                    <strong>{formatPrice(selectedFlight.price, "USD")}</strong>
                  </div>
                  <div className="trip-summary-line">
                    <span>Stay</span>
                    <strong>{formatPrice(selectedStay.price, "USD")}</strong>
                  </div>
                  <div className="trip-summary-total">
                    <span>Estimated total</span>
                    <strong>{formatPrice(bundleTotal, "USD")}</strong>
                  </div>
                  <p className="trip-builder-disclaimer">
                    No flight fare or room is held by this estimate. Each
                    booking has its own availability check, payment, and
                    confirmation.
                  </p>
                  <div className="trip-booking-actions">
                    <button
                      className="stay-card-link"
                      type="button"
                      onClick={() => setIsFlightCheckoutOpen(true)}
                    >
                      Book flight separately
                    </button>
                    <Link
                      className="stay-card-link"
                      href={getStayHref(
                        selectedStay.match,
                        guests,
                        rooms,
                      )}
                    >
                      Book stay separately
                    </Link>
                  </div>
                </>
              ) : (
                <p>Select one flight and one stay to see your estimate.</p>
              )}
            </aside>
          </section>
        )}

        {isFlightCheckoutOpen && selectedFlight && (
          <section className="trip-flight-checkout">
            <FlightBookingCheckout
              offer={selectedFlight}
              travelerCount={travelers}
              onClose={() => setIsFlightCheckoutOpen(false)}
              onOfferUpdated={(updatedOffer) =>
                setSelectedFlight(updatedOffer)
              }
            />
          </section>
        )}
      </main>
    </>
  );
}
