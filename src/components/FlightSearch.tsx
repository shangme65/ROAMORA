"use client";

import Link from "next/link";
import {
  ChangeEvent,
  FormEvent,
  useEffect,
  useMemo,
  useState,
} from "react";

type TripType = "round-trip" | "one-way" | "multi-city";
type SortOption = "recommended" | "price" | "duration" | "departure";
type TimeOfDay = "morning" | "afternoon" | "evening";

type Flight = {
  airline: string;
  departure: string;
  arrival: string;
  duration: number;
  stops: number;
  price: number;
  time: TimeOfDay;
};

type SearchDetails = {
  origin: string;
  destination: string;
  travelers: number;
  cabin: string;
};

const flightInventory: Flight[] = [
  {
    airline: "AeroJet",
    departure: "08:15",
    arrival: "20:05",
    duration: 415,
    stops: 0,
    price: 428,
    time: "morning",
  },
  {
    airline: "NorthStar",
    departure: "13:40",
    arrival: "02:55",
    duration: 495,
    stops: 1,
    price: 367,
    time: "afternoon",
  },
  {
    airline: "SkyWings",
    departure: "18:20",
    arrival: "07:10",
    duration: 470,
    stops: 0,
    price: 512,
    time: "evening",
  },
  {
    airline: "AeroJet",
    departure: "21:50",
    arrival: "10:45",
    duration: 535,
    stops: 1,
    price: 342,
    time: "evening",
  },
];

function toLocalDateString(date: Date) {
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60 * 1000)
    .toISOString()
    .split("T")[0];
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

export default function FlightSearch() {
  const [tripType, setTripType] = useState<TripType>("round-trip");
  const [origin, setOrigin] = useState("New York");
  const [destination, setDestination] = useState("London");
  const [departDate, setDepartDate] = useState("");
  const [returnDate, setReturnDate] = useState("");
  const [today, setToday] = useState("");
  const [travelers, setTravelers] = useState(1);
  const [cabin, setCabin] = useState("Economy");
  const [sortBy, setSortBy] = useState<SortOption>("recommended");
  const [selectedStops, setSelectedStops] = useState<number[]>([]);
  const [selectedTimes, setSelectedTimes] = useState<TimeOfDay[]>([]);
  const [selectedAirlines, setSelectedAirlines] = useState<string[]>([]);
  const [searchDetails, setSearchDetails] = useState<SearchDetails>({
    origin: "New York",
    destination: "London",
    travelers: 1,
    cabin: "Economy",
  });
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    const dates = getDefaultDates();
    setToday(dates.today);
    setDepartDate(dates.depart);
    setReturnDate(dates.returnDate);
  }, []);

  const visibleFlights = useMemo(() => {
    const filtered = flightInventory.filter((flight) => {
      const matchesStops =
        selectedStops.length === 0 ||
        selectedStops.some((stopCount) => flight.stops <= stopCount);
      const matchesTime =
        selectedTimes.length === 0 || selectedTimes.includes(flight.time);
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
          return first.duration - second.duration;
        case "departure":
          return first.departure.localeCompare(second.departure);
        default:
          return (
            first.price +
            first.duration -
            (second.price + second.duration)
          );
      }
    });
  }, [selectedStops, selectedTimes, selectedAirlines, sortBy]);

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

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearchDetails({
      origin: origin.trim(),
      destination: destination.trim(),
      travelers,
      cabin,
    });
    setIsLoading(true);

    window.setTimeout(() => {
      setIsLoading(false);
      document
        .querySelector("#results")
        ?.scrollIntoView({ behavior: "smooth" });
    }, 650);
  }

  function handleDepartChange(event: ChangeEvent<HTMLInputElement>) {
    const value = event.target.value;
    setDepartDate(value);
    if (returnDate < value) {
      setReturnDate(value);
    }
  }

  function clearFilters() {
    setSelectedStops([]);
    setSelectedTimes([]);
    setSelectedAirlines([]);
  }

  const tripLabel =
    tripType === "round-trip"
      ? "Round trip"
      : tripType === "one-way"
        ? "One way"
        : "Multi-city";

  return (
    <>
      <header className="site-header">
        <a className="brand" href="#" aria-label="Roamora home">
          <span className="brand-mark">R</span>
          <span>ROAMORA</span>
        </a>
        <nav aria-label="Main navigation">
          <a href="/">Flights</a>
          <a href="/stays">Stays</a>
          <a href="#about">About</a>
        </nav>
        <Link className="account-button" href="/account">
          My account
        </Link>
      </header>

      <main>
        <section className="hero">
          <div className="hero-copy">
            <p className="eyebrow">The world is waiting</p>
            <h1>Where will you go next?</h1>
            <p>
              Compare flights and discover the right journey for your plans.
            </p>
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
                      ? "Round trip"
                      : type === "one-way"
                        ? "One way"
                        : "Multi-city"}
                  </button>
                ),
              )}
            </div>

            <form onSubmit={handleSubmit}>
              <div className="search-grid">
                <label className="field">
                  <span>From</span>
                  <input
                    value={origin}
                    onChange={(event) => setOrigin(event.target.value)}
                    placeholder="City or airport"
                    autoComplete="off"
                    required
                  />
                </label>
                <button
                  className="swap-button"
                  type="button"
                  aria-label="Swap origin and destination"
                  onClick={() => {
                    setOrigin(destination);
                    setDestination(origin);
                  }}
                >
                  ⇄
                </button>
                <label className="field">
                  <span>To</span>
                  <input
                    value={destination}
                    onChange={(event) => setDestination(event.target.value)}
                    placeholder="City or airport"
                    autoComplete="off"
                    required
                  />
                </label>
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
                      min={departDate}
                      onChange={(event) => setReturnDate(event.target.value)}
                      required
                    />
                  </label>
                )}
                <label className="field">
                  <span>Travelers</span>
                  <select
                    value={travelers}
                    onChange={(event) =>
                      setTravelers(Number(event.target.value))
                    }
                  >
                    {[1, 2, 3, 4, 5].map((count) => (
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
              </div>
              <button className="search-button" type="submit">
                Search flights
              </button>
            </form>
          </div>
        </section>

        <section className="results-section" id="results" aria-live="polite">
          <div className="results-heading">
            <div>
              <p className="eyebrow">Best available fares</p>
              <h2>
                {searchDetails.origin} to {searchDetails.destination}
              </h2>
              <p>
                {tripLabel} · {searchDetails.travelers} traveler
                {searchDetails.travelers === 1 ? "" : "s"} ·{" "}
                {searchDetails.cabin}
              </p>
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
                {["AeroJet", "NorthStar", "SkyWings"].map((airline) => (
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
              {isLoading && (
                <div className="loading-state">
                  <span className="spinner" aria-hidden="true" />
                  <p>Searching available flights...</p>
                </div>
              )}
              {!isLoading && visibleFlights.length > 0 && (
                <div className="flight-list">
                  {visibleFlights.map((flight) => (
                    <article className="flight-card" key={`${flight.airline}-${flight.departure}`}>
                      <div className="flight-main">
                        <div className="airline">
                          <span className="airline-logo" aria-hidden="true">
                            ✈
                          </span>
                          <span>{flight.airline}</span>
                        </div>
                        <div>
                          <div className="flight-route">
                            <span className="time">{flight.departure}</span>
                            <span className="route-line" aria-hidden="true" />
                            <span className="time">{flight.arrival}</span>
                          </div>
                          <div className="flight-meta">
                            {formatDuration(flight.duration)} ·{" "}
                            {flight.stops === 0
                              ? "Nonstop"
                              : `${flight.stops} stop`}
                          </div>
                        </div>
                      </div>
                      <div className="fare">
                        <strong>${flight.price}</strong>
                        <span>per traveler · {tripLabel.toLowerCase()}</span>
                        <button
                          type="button"
                          onClick={() =>
                            window.alert(
                              `${flight.airline} selected. The secure checkout step is next.`,
                            )
                          }
                        >
                          View fare
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
              {!isLoading && visibleFlights.length === 0 && (
                <div className="empty-state">
                  <h3>No flights match these filters</h3>
                  <p>Try clearing a filter or changing your route.</p>
                </div>
              )}
            </div>
          </div>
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
