"use client";

import Link from "next/link";
import {
  ChangeEvent,
  FormEvent,
  useEffect,
  useMemo,
  useState,
} from "react";
import AirportLocationInput from "./AirportLocationInput";
import FlightBookingCheckout from "./FlightBookingCheckout";
import { LanguageSelector, useLocale } from "../lib/localization";
import type {
  FlightLocation,
  FlightOffer,
  FlightSearchSegment,
} from "../types/flights";
import {
  isFlightCurrency,
  supportedFlightCurrencies,
  type FlightCurrency,
} from "../types/flights";

type TripType = "round-trip" | "one-way" | "multi-city";
type SortOption = "recommended" | "price" | "duration" | "departure";
type TimeOfDay = "morning" | "afternoon" | "evening";

type SearchDetails = {
  tripType: TripType;
  origin: string;
  destination: string;
  departureDate: string;
  returnDate: string;
  legs: { origin: string; destination: string; departureDate: string }[];
  travelers: number;
  cabin: string;
  currency: FlightCurrency;
  flexibleDates: boolean;
  includeNearbyAirports: boolean;
};

type MultiCitySegment = {
  originText: string;
  originLocation: FlightLocation | null;
  destinationText: string;
  destinationLocation: FlightLocation | null;
  departureDate: string;
};

const defaultOrigin: FlightLocation = {
  code: "NYC",
  cityCode: "NYC",
  name: "New York",
  cityName: "New York",
  countryName: "United States",
  detailedName: "New York, United States",
  subtype: "CITY",
};

const defaultDestination: FlightLocation = {
  code: "LON",
  cityCode: "LON",
  name: "London",
  cityName: "London",
  countryName: "United Kingdom",
  detailedName: "London, United Kingdom",
  subtype: "CITY",
};

function toLocalDateString(date: Date) {
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60 * 1000)
    .toISOString()
    .split("T")[0];
}

function shiftDate(value: string, days: number) {
  const shifted = new Date(`${value}T00:00:00Z`);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted.toISOString().slice(0, 10);
}

function getDefaultDates() {
  const today = new Date();
  const depart = new Date(today);
  const returnDate = new Date(today);
  depart.setDate(today.getDate() + 14);
  returnDate.setDate(today.getDate() + 21);
  return {
    today: toLocalDateString(today),
    depart: toLocalDateString(depart),
    returnDate: toLocalDateString(returnDate),
  };
}

function formatDuration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return `${hours}h ${remainingMinutes}m`;
}

function getTimeOfDay(value: string): TimeOfDay {
  const hour = Number(value.slice(11, 13));
  if (hour < 12) return "morning";
  if (hour < 18) return "afternoon";
  return "evening";
}

function formatPrice(value: number, currency: string) {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
  }).format(value);
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00Z`));
}

export default function FlightSearch() {
  const { text } = useLocale();
  const [tripType, setTripType] = useState<TripType>("round-trip");
  const [origin, setOrigin] = useState(
    `${defaultOrigin.detailedName} (${defaultOrigin.code})`,
  );
  const [destination, setDestination] = useState(
    `${defaultDestination.detailedName} (${defaultDestination.code})`,
  );
  const [originLocation, setOriginLocation] =
    useState<FlightLocation | null>(defaultOrigin);
  const [destinationLocation, setDestinationLocation] =
    useState<FlightLocation | null>(defaultDestination);
  const [departDate, setDepartDate] = useState("");
  const [returnDate, setReturnDate] = useState("");
  const [today, setToday] = useState("");
  const [multiCitySegments, setMultiCitySegments] = useState<
    MultiCitySegment[]
  >([]);
  const [travelers, setTravelers] = useState(1);
  const [cabin, setCabin] = useState("Economy");
  const [currency, setCurrency] = useState<FlightCurrency>("USD");
  const [flexibleDates, setFlexibleDates] = useState(false);
  const [includeNearbyAirports, setIncludeNearbyAirports] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>("recommended");
  const [selectedStops, setSelectedStops] = useState<number[]>([]);
  const [selectedTimes, setSelectedTimes] = useState<TimeOfDay[]>([]);
  const [selectedAirlines, setSelectedAirlines] = useState<string[]>([]);
  const [flights, setFlights] = useState<FlightOffer[]>([]);
  const [searchMode, setSearchMode] = useState<
    "test" | "production" | null
  >(null);
  const [searchError, setSearchError] = useState("");
  const [actionMessage, setActionMessage] = useState("");
  const [selectedOffer, setSelectedOffer] = useState<FlightOffer | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchDetails, setSearchDetails] = useState<SearchDetails>({
    tripType: "round-trip",
    origin: defaultOrigin.cityName,
    destination: defaultDestination.cityName,
    departureDate: "",
    returnDate: "",
    legs: [],
    travelers: 1,
    cabin: "Economy",
    currency: "USD",
    flexibleDates: false,
    includeNearbyAirports: false,
  });
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    const dates = getDefaultDates();
    setToday(dates.today);
    setDepartDate(dates.depart);
    setReturnDate(dates.returnDate);
    setMultiCitySegments([
      {
        originText: `${defaultOrigin.detailedName} (${defaultOrigin.code})`,
        originLocation: defaultOrigin,
        destinationText: `${defaultDestination.detailedName} (${defaultDestination.code})`,
        destinationLocation: defaultDestination,
        departureDate: dates.depart,
      },
      {
        originText: `${defaultDestination.detailedName} (${defaultDestination.code})`,
        originLocation: defaultDestination,
        destinationText: `${defaultOrigin.detailedName} (${defaultOrigin.code})`,
        destinationLocation: defaultOrigin,
        departureDate: dates.returnDate,
      },
    ]);
  }, []);

  const visibleFlights = useMemo(() => {
    const filtered = flights.filter((flight) => {
      const stops = Math.max(...flight.legs.map((leg) => leg.stops));
      const matchesStops =
        selectedStops.length === 0 ||
        selectedStops.some((stopCount) => stops <= stopCount);
      const matchesTime =
        selectedTimes.length === 0 ||
        selectedTimes.includes(getTimeOfDay(flight.legs[0].departureAt));
      const matchesAirline =
        selectedAirlines.length === 0 ||
        selectedAirlines.includes(flight.airline);
      return matchesStops && matchesTime && matchesAirline;
    });

    return [...filtered].sort((first, second) => {
      switch (sortBy) {
        case "price":
          return first.price - second.price;
        case "duration":
          return (
            first.legs.reduce((total, leg) => total + leg.durationMinutes, 0) -
            second.legs.reduce((total, leg) => total + leg.durationMinutes, 0)
          );
        case "departure":
          return first.legs[0].departureAt.localeCompare(
            second.legs[0].departureAt,
          );
        default:
          return first.price - second.price;
      }
    });
  }, [flights, selectedStops, selectedTimes, selectedAirlines, sortBy]);

  function toggleNumberFilter(
    value: number,
    selected: number[],
    setSelected: (values: number[]) => void,
  ) {
    setSelected(
      selected.includes(value)
        ? selected.filter((item) => item !== value)
        : [...selected, value],
    );
  }

  function toggleStringFilter<T extends string>(
    value: T,
    selected: T[],
    setSelected: (values: T[]) => void,
  ) {
    setSelected(
      selected.includes(value)
        ? selected.filter((item) => item !== value)
        : [...selected, value],
    );
  }

  function updateMultiCitySegment(
    index: number,
    changes: Partial<MultiCitySegment>,
  ) {
    setMultiCitySegments((segments) =>
      segments.map((segment, segmentIndex) =>
        segmentIndex === index ? { ...segment, ...changes } : segment,
      ),
    );
  }

  function addMultiCitySegment() {
    setMultiCitySegments((segments) => {
      if (segments.length >= 6) return segments;
      const previous = segments[segments.length - 1];
      const nextDate = previous?.departureDate
        ? shiftDate(previous.departureDate, 1)
        : departDate;
      return [
        ...segments,
        {
          originText: previous?.destinationText ?? "",
          originLocation: previous?.destinationLocation ?? null,
          destinationText: "",
          destinationLocation: null,
          departureDate: nextDate,
        },
      ];
    });
  }

  function removeMultiCitySegment(index: number) {
    setMultiCitySegments((segments) =>
      segments.length > 2
        ? segments.filter((_, segmentIndex) => segmentIndex !== index)
        : segments,
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearchError("");
    setActionMessage("");
    setSearchMode(null);
    setHasSearched(true);
    setFlights([]);
    setSelectedOffer(null);
    let requestBody: Record<string, unknown>;
    let routeDetails: SearchDetails["legs"];
    if (tripType === "multi-city") {
      if (
        multiCitySegments.length < 2 ||
        multiCitySegments.length > 6 ||
        multiCitySegments.some(
          (segment) =>
            !segment.originLocation ||
            !segment.destinationLocation ||
            !segment.departureDate,
        )
      ) {
        setSearchError(
          "Choose an airport or city and a departure date for every flight.",
        );
        return;
      }
      const segments = multiCitySegments.map(
        (segment): FlightSearchSegment => ({
          originCode: segment.originLocation!.code,
          originCityCode: segment.originLocation!.cityCode,
          destinationCode: segment.destinationLocation!.code,
          destinationCityCode: segment.destinationLocation!.cityCode,
          departureDate: segment.departureDate,
        }),
      );
      if (
        segments.some(
          (segment, index) =>
            (includeNearbyAirports
              ? segment.originCityCode === segment.destinationCityCode
              : segment.originCode === segment.destinationCode) ||
            (index > 0 &&
              segment.departureDate < segments[index - 1].departureDate),
        )
      ) {
        setSearchError(
          "Each flight needs a different origin and destination, and dates must be chronological.",
        );
        return;
      }
      routeDetails = multiCitySegments.map((segment) => ({
        origin:
          segment.originLocation?.cityName ||
          segment.originLocation?.name ||
          "",
        destination:
          segment.destinationLocation?.cityName ||
          segment.destinationLocation?.name ||
          "",
        departureDate: segment.departureDate,
      }));
      requestBody = {
        tripType,
        segments,
        travelers,
        cabin,
        currency,
        flexibleDates: false,
        includeNearbyAirports,
      };
    } else {
      if (!originLocation || !destinationLocation) {
        setSearchError("Choose both locations from the airport suggestions.");
        return;
      }
      if (!departDate || (tripType === "round-trip" && !returnDate)) {
        setSearchError("Choose valid travel dates.");
        return;
      }
      routeDetails = [
        {
          origin: originLocation.cityName || originLocation.name,
          destination:
            destinationLocation.cityName || destinationLocation.name,
          departureDate: departDate,
        },
        ...(tripType === "round-trip"
          ? [
              {
                origin: destinationLocation.cityName || destinationLocation.name,
                destination: originLocation.cityName || originLocation.name,
                departureDate: returnDate,
              },
            ]
          : []),
      ];
      requestBody = {
        originCode: originLocation.code,
        originCityCode: originLocation.cityCode,
        destinationCode: destinationLocation.code,
        destinationCityCode: destinationLocation.cityCode,
        departureDate: departDate,
        ...(tripType === "round-trip" ? { returnDate } : {}),
        travelers,
        cabin,
        currency,
        tripType,
        flexibleDates,
        includeNearbyAirports,
      };
    }

    setSearchDetails({
      tripType,
      origin: routeDetails[0]?.origin ?? "",
      destination: routeDetails[routeDetails.length - 1]?.destination ?? "",
      departureDate: routeDetails[0]?.departureDate ?? "",
      returnDate:
        tripType === "round-trip" ? routeDetails[1]?.departureDate ?? "" : "",
      legs: routeDetails,
      travelers,
      cabin,
      currency,
      flexibleDates: tripType === "multi-city" ? false : flexibleDates,
      includeNearbyAirports,
    });
    setIsLoading(true);

    try {
      const response = await fetch("/api/flights/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestBody),
      });
      const result = (await response.json()) as {
        flights?: FlightOffer[];
        error?: string;
        searchMode?: "test" | "production";
      };
      if (!response.ok || !result.flights) {
        setSearchError(result.error ?? "Flight search could not be completed.");
        return;
      }
      setFlights(result.flights);
      setSearchMode(result.searchMode ?? "test");
      setSelectedAirlines([]);
      document
        .querySelector("#results")
        ?.scrollIntoView({ behavior: "smooth" });
    } catch {
      setSearchError("Flight search is unavailable. Please try again.");
    } finally {
      setIsLoading(false);
    }
  }

  function handleDepartChange(event: ChangeEvent<HTMLInputElement>) {
    const value = event.target.value;
    setDepartDate(value);
    if (returnDate <= value) {
      setReturnDate(shiftDate(value, 1));
    }
  }

  function clearFilters() {
    setSelectedStops([]);
    setSelectedTimes([]);
    setSelectedAirlines([]);
  }

  const resultTripLabel =
    searchDetails.tripType === "round-trip"
      ? "Round trip"
      : searchDetails.tripType === "one-way"
        ? "One way"
        : "Multi-city";
  const resultRouteLabel =
    searchDetails.tripType === "multi-city"
      ? searchDetails.legs
          .map((leg) => `${leg.origin} → ${leg.destination}`)
          .join(" · ")
      : `${searchDetails.origin} to ${searchDetails.destination}`;

  return (
    <>
      <header className="site-header">
        <a className="brand" href="#" aria-label="Roamora home">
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
          <a href="#about">About</a>
        </nav>
        <Link className="account-button" href="/account">
          {text.account}
        </Link>
        <LanguageSelector />
      </header>

      <main>
        <section className="hero">
          <div className="hero-copy">
            <p className="eyebrow">{text.flightEyebrow}</p>
            <h1>{text.flightTitle}</h1>
            <p>{text.flightIntro}</p>
          </div>

          <div className="search-panel" id="search">
            <div className="trip-types" aria-label="Journey type">
              {(["round-trip", "one-way", "multi-city"] as TripType[]).map(
                (type) => (
                  <button
                    className={`trip-type ${tripType === type ? "is-active" : ""}`}
                    type="button"
                    key={type}
                    onClick={() => setTripType(type)}
                  >
                    {type === "round-trip"
                      ? text.round
                      : type === "one-way"
                        ? text.oneWay
                        : text.multi}
                  </button>
                ),
              )}
            </div>

            <form onSubmit={handleSubmit}>
              {tripType === "multi-city" ? (
                <div className="multi-city-list">
                  {multiCitySegments.map((segment, index) => (
                    <div className="multi-city-leg" key={index}>
                      <div className="multi-city-leg-heading">
                        <strong>Flight {index + 1}</strong>
                        {multiCitySegments.length > 2 && (
                          <button
                            type="button"
                            onClick={() => removeMultiCitySegment(index)}
                          >
                            Remove
                          </button>
                        )}
                      </div>
                      <AirportLocationInput
                        id={`multi-origin-${index}`}
                        label="From"
                        value={segment.originText}
                        selectedLocation={segment.originLocation}
                        onValueChange={(value) =>
                          updateMultiCitySegment(index, {
                            originText: value,
                            originLocation: null,
                          })
                        }
                        onSelect={(location) =>
                          updateMultiCitySegment(index, {
                            originLocation: location,
                            originText: `${location.detailedName} (${location.code})`,
                          })
                        }
                      />
                      <AirportLocationInput
                        id={`multi-destination-${index}`}
                        label="To"
                        value={segment.destinationText}
                        selectedLocation={segment.destinationLocation}
                        onValueChange={(value) =>
                          updateMultiCitySegment(index, {
                            destinationText: value,
                            destinationLocation: null,
                          })
                        }
                        onSelect={(location) =>
                          updateMultiCitySegment(index, {
                            destinationLocation: location,
                            destinationText: `${location.detailedName} (${location.code})`,
                          })
                        }
                      />
                      <label className="field">
                        <span>Depart</span>
                        <input
                          type="date"
                          value={segment.departureDate}
                          min={
                            index === 0
                              ? today
                              : multiCitySegments[index - 1].departureDate ||
                                today
                          }
                          onChange={(event) =>
                            updateMultiCitySegment(index, {
                              departureDate: event.target.value,
                            })
                          }
                          required
                        />
                      </label>
                    </div>
                  ))}
                  <button
                    className="multi-city-add"
                    type="button"
                    onClick={addMultiCitySegment}
                    disabled={multiCitySegments.length >= 6}
                  >
                    Add another flight
                  </button>
                </div>
              ) : (
                <div className="search-grid">
                  <AirportLocationInput
                    id="flight-origin"
                    label="From"
                    value={origin}
                    selectedLocation={originLocation}
                    onValueChange={(value) => {
                      setOrigin(value);
                      setOriginLocation(null);
                    }}
                    onSelect={(location) => {
                      setOriginLocation(location);
                      setOrigin(`${location.detailedName} (${location.code})`);
                    }}
                  />
                  <button
                    className="swap-button"
                    type="button"
                    aria-label="Swap origin and destination"
                    onClick={() => {
                      setOrigin(destination);
                      setDestination(origin);
                      setOriginLocation(destinationLocation);
                      setDestinationLocation(originLocation);
                    }}
                  >
                    ⇄
                  </button>
                  <AirportLocationInput
                    id="flight-destination"
                    label="To"
                    value={destination}
                    selectedLocation={destinationLocation}
                    onValueChange={(value) => {
                      setDestination(value);
                      setDestinationLocation(null);
                    }}
                    onSelect={(location) => {
                      setDestinationLocation(location);
                      setDestination(
                        `${location.detailedName} (${location.code})`,
                      );
                    }}
                  />
                  <label className="field">
                    <span>Depart</span>
                    <input
                      type="date"
                      value={departDate}
                      min={today}
                      onChange={handleDepartChange}
                      required
                    />
                  </label>
                  {tripType === "round-trip" && (
                    <label className="field return-field">
                      <span>Return</span>
                      <input
                        type="date"
                        value={returnDate}
                        min={departDate ? shiftDate(departDate, 1) : undefined}
                        onChange={(event) => setReturnDate(event.target.value)}
                        required
                      />
                    </label>
                  )}
                </div>
              )}
              <div className="search-grid flight-passenger-fields">
                <label className="field">
                  <span>Travelers</span>
                  <select
                    value={travelers}
                    onChange={(event) =>
                      setTravelers(Number(event.target.value))
                    }
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((count) => (
                      <option value={count} key={count}>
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
                  <span>Currency</span>
                  <select
                    value={currency}
                    onChange={(event) => {
                      if (isFlightCurrency(event.target.value)) {
                        setCurrency(event.target.value);
                      }
                    }}
                  >
                    {supportedFlightCurrencies.map((supportedCurrency) => (
                      <option key={supportedCurrency} value={supportedCurrency}>
                        {supportedCurrency}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="flight-search-options">
                {tripType !== "multi-city" && (
                  <label>
                    <input
                      type="checkbox"
                      checked={flexibleDates}
                      onChange={(event) =>
                        setFlexibleDates(event.target.checked)
                      }
                    />
                    Flexible dates (±3 days)
                  </label>
                )}
                <label>
                  <input
                    type="checkbox"
                    checked={includeNearbyAirports}
                    onChange={(event) =>
                      setIncludeNearbyAirports(event.target.checked)
                    }
                  />
                  Include other airports in each metro area
                </label>
              </div>
              <p className="flight-search-hint">
                Select a city or airport suggestion. Nearby-airport search uses
                that location’s metropolitan airport group.
              </p>
              <button
                className="search-button"
                type="submit"
                disabled={isLoading}
              >
                {text.flightSearch}
              </button>
            </form>
          </div>
        </section>

        <section className="results-section" id="results" aria-live="polite">
          <div className="results-heading">
            <div>
              <p className="eyebrow">
                {searchMode === "production"
                  ? "Live flight offers"
                  : searchMode === "test"
                    ? "Duffel test offers"
                    : "Flight search"}
              </p>
              <h2>{resultRouteLabel}</h2>
              <p>
                {resultTripLabel} · {searchDetails.travelers} traveler
                {searchDetails.travelers === 1 ? "" : "s"} ·{" "}
                {searchDetails.cabin}
                {" · "}
                {searchDetails.currency}
                {searchDetails.tripType !== "multi-city" &&
                  searchDetails.departureDate &&
                  ` · ${formatDate(searchDetails.departureDate)}`}
                {searchDetails.tripType === "round-trip" &&
                  searchDetails.returnDate &&
                  ` – ${formatDate(searchDetails.returnDate)}`}
                {searchDetails.flexibleDates && " · ±3 days"}
                {searchDetails.includeNearbyAirports && " · Nearby airports"}
              </p>
              {searchDetails.tripType === "multi-city" &&
                searchDetails.legs.length > 0 && (
                  <p className="multi-city-dates">
                    {searchDetails.legs
                      .map(
                        (leg, index) =>
                          `Flight ${index + 1}: ${formatDate(leg.departureDate)}`,
                      )
                      .join(" · ")}
                  </p>
                )}
              {searchDetails.departureDate && (
                <p className="flight-disclaimer">
                  Provider fares can change before booking. Verify the final
                  price and rules before purchase.
                </p>
              )}
              <p className="flight-emissions-method">Flight estimates are per traveler and cover flight emissions only. <a href="https://assets.publishing.service.gov.uk/media/6a2940543b15d05a7ce3202e/2026-GHG-conversion-factors-methodology-report.pdf" target="_blank" rel="noreferrer">Factor methodology ↗</a></p>
            </div>
            <label className="sort-field">
              <span>Sort by</span>
              <select
                value={sortBy}
                onChange={(event) =>
                  setSortBy(event.target.value as SortOption)
                }
              >
                <option value="recommended">Recommended</option>
                <option value="price">Lowest price</option>
                <option value="duration">Shortest duration</option>
                <option value="departure">Earliest departure</option>
              </select>
            </label>
          </div>

          <div className="results-layout">
            <aside className="filters" aria-label="Flight filters">
              <div className="filter-heading">
                <h3>Filters</h3>
                <button type="button" onClick={clearFilters}>
                  Clear all
                </button>
              </div>
              <fieldset>
                <legend>Stops</legend>
                {[0, 1].map((stops) => (
                  <label key={stops}>
                    <input
                      type="checkbox"
                      checked={selectedStops.includes(stops)}
                      onChange={() =>
                        toggleNumberFilter(
                          stops,
                          selectedStops,
                          setSelectedStops,
                        )
                      }
                    />
                    {stops === 0 ? "Nonstop" : "Up to 1 stop"}
                  </label>
                ))}
              </fieldset>
              <fieldset>
                <legend>Departure time</legend>
                {(["morning", "afternoon", "evening"] as TimeOfDay[]).map(
                  (time) => (
                    <label key={time}>
                      <input
                        type="checkbox"
                        checked={selectedTimes.includes(time)}
                        onChange={() =>
                          toggleStringFilter(
                            time,
                            selectedTimes,
                            setSelectedTimes,
                          )
                        }
                      />
                      {time.charAt(0).toUpperCase() + time.slice(1)}
                    </label>
                  ),
                )}
              </fieldset>
              <fieldset>
                <legend>Airlines</legend>
                {[...new Set(flights.map((flight) => flight.airline))]
                  .sort()
                  .map((airline) => (
                  <label key={airline}>
                    <input
                      type="checkbox"
                      checked={selectedAirlines.includes(airline)}
                      onChange={() =>
                        toggleStringFilter(
                          airline,
                          selectedAirlines,
                          setSelectedAirlines,
                        )
                      }
                    />
                    {airline}
                  </label>
                  ))}
              </fieldset>
            </aside>

            <div>
              {searchError && (
                <div className="empty-state flight-search-error" role="alert">
                  <h3>Flight search could not be completed</h3>
                  <p>{searchError}</p>
                </div>
              )}
              {isLoading && (
                <div className="loading-state">
                  <span className="spinner" aria-hidden="true" />
                  <p>Searching live flight offers...</p>
                </div>
              )}
              {!isLoading && visibleFlights.length > 0 && (
                <div className="flight-list">
                  {visibleFlights.map((flight) => (
                    <article className="flight-card" key={flight.id}>
                      <div className="flight-main">
                        <div className="airline">
                          <span className="airline-logo" aria-hidden="true">
                            ✈
                          </span>
                          <span>{flight.airline}</span>
                        </div>
                        {flight.estimatedEmissionsKgPerPassenger !== undefined && <p className="flight-emissions">Estimated flight emissions: {flight.estimatedEmissionsKgPerPassenger.toFixed(1)} kg CO₂e per traveler</p>}
                        <div className="flight-legs">
                          {flight.legs.map((leg, index) => (
                            <div className="flight-leg" key={`${flight.id}-${index}`}>
                              <p className="flight-leg-label">
                                {searchDetails.tripType === "multi-city"
                                  ? `Flight ${index + 1}`
                                  : searchDetails.tripType === "round-trip" &&
                                      index === 1
                                    ? "Return"
                                    : "Outbound"}
                              </p>
                              <div className="flight-route">
                                <span className="time">
                                  {leg.departureAt.slice(11, 16)}
                                  <small>{leg.originCode}</small>
                                </span>
                                <span
                                  className="route-line"
                                  aria-hidden="true"
                                />
                                <span className="time">
                                  {leg.arrivalAt.slice(11, 16)}
                                  <small>{leg.destinationCode}</small>
                                </span>
                              </div>
                              <div className="flight-meta">
                                {formatDate(leg.departureAt.slice(0, 10))} ·{" "}
                                {formatDuration(leg.durationMinutes)} ·{" "}
                                {leg.stops === 0
                                  ? "Nonstop"
                                  : `${leg.stops} stop${leg.stops === 1 ? "" : "s"}`}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                      <div className="fare">
                        <strong>{formatPrice(flight.price, flight.currency)}</strong>
                        <span>
                          total for {searchDetails.travelers} traveler
                          {searchDetails.travelers === 1 ? "" : "s"}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedOffer(flight);
                            setActionMessage("");
                          }}
                        >
                          Book this flight
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
              {actionMessage && (
                <p className="flight-action-message" role="status">
                  {actionMessage}
                </p>
              )}
              {!isLoading &&
                !searchError &&
                hasSearched &&
                flights.length > 0 &&
                visibleFlights.length === 0 && (
                <div className="empty-state">
                  <h3>No flights match these filters</h3>
                  <p>Try clearing a filter or changing your route.</p>
                </div>
              )}
              {!isLoading && !hasSearched && (
                <div className="empty-state">
                  <h3>Search flight offers</h3>
                  <p>
                    Choose your route and dates to compare prices from
                    Duffel.
                  </p>
                </div>
              )}
              {!isLoading &&
                hasSearched &&
                !searchError &&
                flights.length === 0 && (
                  <div className="empty-state">
                    <h3>No offers found for these dates</h3>
                    <p>
                      Try flexible dates, nearby airports, or a different
                      route.
                    </p>
                  </div>
                )}
            </div>
          </div>
          {selectedOffer && (
            <FlightBookingCheckout
              key={`${selectedOffer.id}-${selectedOffer.legs.map((leg) => leg.departureAt).join("-")}`}
              offer={selectedOffer}
              travelerCount={searchDetails.travelers}
              onClose={() => setSelectedOffer(null)}
              onOfferUpdated={(offer) => setSelectedOffer(offer)}
            />
          )}
        </section>

        <section className="about-section" id="about">
          <p className="eyebrow">Built for easier travel</p>
          <h2>Search clearly. Book confidently.</h2>
          <p>
            Roamora brings flight details, fare rules, and trip planning into
            one straightforward experience.
          </p>
        </section>
      </main>

      <footer>
        <a className="brand footer-brand" href="#">
          <span className="brand-mark">R</span>
          <span>ROAMORA</span>
        </a>
        <p>Travel well. Travel with confidence.</p>
        <p>© 2026 Roamora</p>
      </footer>
    </>
  );
}
