import { NextResponse } from "next/server";
import {
  FlightProviderError,
  getAmadeusJson,
  postAmadeusJson,
  signFlightOffer,
} from "../../../../lib/amadeus";
import type {
  FlightLeg,
  FlightOffer,
  FlightSearchSegment,
} from "../../../../types/flights";
import {
  isFlightCurrency,
  type FlightCurrency,
} from "../../../../types/flights";

export const runtime = "nodejs";

type SearchInput = {
  originCode?: string;
  originCityCode?: string;
  destinationCode?: string;
  destinationCityCode?: string;
  departureDate?: string;
  returnDate?: string;
  travelers: number;
  cabin: string;
  tripType: string;
  flexibleDates: boolean;
  includeNearbyAirports: boolean;
  currency?: FlightCurrency;
  segments?: FlightSearchSegment[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

function shiftDate(value: string, days: number) {
  const shifted = new Date(`${value}T00:00:00Z`);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted.toISOString().slice(0, 10);
}

function isIataCode(value: unknown): value is string {
  return typeof value === "string" && /^[A-Z]{3}$/.test(value);
}

function isFlightSearchSegment(value: unknown): value is FlightSearchSegment {
  return (
    isRecord(value) &&
    isIataCode(value.originCode) &&
    isIataCode(value.originCityCode) &&
    isIataCode(value.destinationCode) &&
    isIataCode(value.destinationCityCode) &&
    typeof value.departureDate === "string"
  );
}

function isSearchInput(value: unknown): value is SearchInput {
  if (!isRecord(value)) return false;
  const commonFieldsAreValid =
    typeof value.travelers === "number" &&
    Number.isInteger(value.travelers) &&
    typeof value.cabin === "string" &&
    typeof value.tripType === "string" &&
    typeof value.flexibleDates === "boolean" &&
    typeof value.includeNearbyAirports === "boolean" &&
    (value.currency === undefined || isFlightCurrency(value.currency)) &&
    (value.returnDate === undefined || typeof value.returnDate === "string");
  if (!commonFieldsAreValid) return false;

  if (value.tripType === "multi-city") {
    return (
      Array.isArray(value.segments) &&
      value.segments.length >= 2 &&
      value.segments.length <= 6 &&
      value.segments.every(isFlightSearchSegment)
    );
  }

  return (
    isIataCode(value.originCode) &&
    isIataCode(value.originCityCode) &&
    isIataCode(value.destinationCode) &&
    isIataCode(value.destinationCityCode) &&
    typeof value.departureDate === "string" &&
    value.segments === undefined
  );
}

function parseDuration(value: unknown) {
  if (typeof value !== "string") return undefined;
  const match = value.match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/);
  if (!match || (!match[1] && !match[2] && !match[3])) return undefined;
  const minutes =
    Number(match[1] ?? 0) * 1440 +
    Number(match[2] ?? 0) * 60 +
    Number(match[3] ?? 0);
  return minutes > 0 ? minutes : undefined;
}

function isDateTime(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value) &&
    isDate(value.slice(0, 10)) &&
    !Number.isNaN(Date.parse(value))
  );
}

function parseLeg(value: unknown): FlightLeg {
  if (!isRecord(value) || !Array.isArray(value.segments) || !value.segments.length) {
    throw new FlightProviderError(
      "The flight search provider returned an invalid itinerary.",
      502,
    );
  }
  const segments = value.segments;
  const first = segments[0];
  const last = segments[segments.length - 1];
  if (
    !isRecord(first) ||
    !isRecord(last) ||
    !isRecord(first.departure) ||
    !isRecord(last.arrival) ||
    !isIataCode(first.departure.iataCode) ||
    !isIataCode(last.arrival.iataCode) ||
    !isDateTime(first.departure.at) ||
    !isDateTime(last.arrival.at)
  ) {
    throw new FlightProviderError(
      "The flight search provider returned an invalid itinerary.",
      502,
    );
  }
  const durationMinutes = parseDuration(value.duration);
  if (durationMinutes === undefined) {
    throw new FlightProviderError(
      "The flight search provider returned an invalid itinerary duration.",
      502,
    );
  }
  return {
    originCode: first.departure.iataCode,
    destinationCode: last.arrival.iataCode,
    departureAt: first.departure.at,
    arrivalAt: last.arrival.at,
    durationMinutes,
    stops: Math.max(0, segments.length - 1),
  };
}

function parseOffer(
  value: unknown,
  carriers: Record<string, unknown>,
  currency: FlightCurrency,
): FlightOffer {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    !Array.isArray(value.itineraries) ||
    value.itineraries.length === 0 ||
    !isRecord(value.price)
  ) {
    throw new FlightProviderError(
      "The flight search provider returned an invalid offer.",
      502,
    );
  }
  const airlineCode = Array.isArray(value.validatingAirlineCodes)
    ? value.validatingAirlineCodes.find(
        (code): code is string =>
          typeof code === "string" && /^[A-Z0-9]{2}$/.test(code),
      )
    : undefined;
  const airlineName =
    airlineCode && typeof carriers[airlineCode] === "string"
      ? carriers[airlineCode]
      : airlineCode;
  const priceValue = value.price.grandTotal ?? value.price.total;
  const price = typeof priceValue === "string" ? Number(priceValue) : NaN;
  if (
    !airlineCode ||
    !airlineName ||
    !Number.isFinite(price) ||
    value.price.currency !== currency
  ) {
    throw new FlightProviderError(
      "The flight search provider returned an invalid offer.",
      502,
    );
  }
  return {
    id: value.id,
    airline: airlineName,
    airlineCode,
    legs: value.itineraries.map(parseLeg),
    price,
    currency,
    bookingToken: signFlightOffer(value),
  };
}

function getCabinCode(cabin: string) {
  switch (cabin) {
    case "Economy":
      return "ECONOMY";
    case "Premium economy":
      return "PREMIUM_ECONOMY";
    case "Business":
      return "BUSINESS";
    case "First":
      return "FIRST";
    default:
      return undefined;
  }
}

async function getOffers(
  input: SearchInput,
  originLocationCode: string,
  destinationLocationCode: string,
  departureDate: string,
  returnDate: string | undefined,
  currency: FlightCurrency,
) {
  const parameters: Record<string, string> = {
    originLocationCode,
    destinationLocationCode,
    departureDate,
    adults: String(input.travelers),
    travelClass: getCabinCode(input.cabin) ?? "",
    currencyCode: currency,
    max: "30",
  };
  if (returnDate) parameters.returnDate = returnDate;

  const payload = await getAmadeusJson(
    "/v2/shopping/flight-offers",
    parameters,
  );
  if (!isRecord(payload) || !Array.isArray(payload.data)) {
    throw new FlightProviderError(
      "The flight search provider returned invalid offer data.",
      502,
    );
  }
  const dictionaries = isRecord(payload.dictionaries)
    ? payload.dictionaries
    : {};
  const carriers = isRecord(dictionaries.carriers)
    ? dictionaries.carriers
    : {};
  return payload.data.map((offer) => parseOffer(offer, carriers, currency));
}

async function getMultiCityOffers(
  input: SearchInput,
  segments: FlightSearchSegment[],
  currency: FlightCurrency,
) {
  const originDestinations = segments.map((segment, index) => ({
    id: String(index + 1),
    originLocationCode: input.includeNearbyAirports
      ? segment.originCityCode
      : segment.originCode,
    destinationLocationCode: input.includeNearbyAirports
      ? segment.destinationCityCode
      : segment.destinationCode,
    departureDateTimeRange: { date: segment.departureDate },
  }));
  const payload = await postAmadeusJson(
    "/v2/shopping/flight-offers",
    {
      currencyCode: currency,
      sources: ["GDS"],
      originDestinations,
      travelers: Array.from({ length: input.travelers }, (_, index) => ({
        id: String(index + 1),
        travelerType: "ADULT",
      })),
      searchCriteria: {
        flightFilters: {
          cabinRestrictions: [
            {
              cabin: getCabinCode(input.cabin),
              coverage: "MOST_SEGMENTS",
              originDestinationIds: segments.map((_, index) =>
                String(index + 1),
              ),
            },
          ],
        },
      },
    },
  );
  if (!isRecord(payload) || !Array.isArray(payload.data)) {
    throw new FlightProviderError(
      "The flight search provider returned invalid offer data.",
      502,
    );
  }
  const dictionaries = isRecord(payload.dictionaries)
    ? payload.dictionaries
    : {};
  const carriers = isRecord(dictionaries.carriers)
    ? dictionaries.carriers
    : {};
  return payload.data.map((offer) => parseOffer(offer, carriers, currency));
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "The flight search request contains invalid JSON." },
      { status: 400 },
    );
  }

  if (!isSearchInput(body)) {
    return NextResponse.json(
      { error: "Provide valid locations, dates, travelers, and cabin class." },
      { status: 400 },
    );
  }
  if (
    body.tripType !== "one-way" &&
    body.tripType !== "round-trip" &&
    body.tripType !== "multi-city"
  ) {
    return NextResponse.json(
      { error: "Choose a one-way, round-trip, or multi-city journey." },
      { status: 400 },
    );
  }

  const today = new Date().toISOString().slice(0, 10);
  const latestTravelDate = shiftDate(today, 365);
  const segments =
    body.tripType === "multi-city" ? body.segments : undefined;
  if (
    body.tripType === "multi-city" &&
    (!segments ||
      body.flexibleDates ||
      segments.some(
        (segment, index) =>
          !isDate(segment.departureDate) ||
          segment.departureDate < today ||
          segment.departureDate > latestTravelDate ||
          (index > 0 &&
            segment.departureDate < segments[index - 1].departureDate),
      ) ||
      segments.some((segment) => {
        const origin = body.includeNearbyAirports
          ? segment.originCityCode
          : segment.originCode;
        const destination = body.includeNearbyAirports
          ? segment.destinationCityCode
          : segment.destinationCode;
        return origin === destination;
      }))
  ) {
    return NextResponse.json(
      {
        error:
          "Multi-city trips need 2–6 valid routes with chronological dates and different airports.",
      },
      { status: 400 },
    );
  }

  if (
    (body.tripType !== "multi-city" &&
      (!body.departureDate ||
        !isDate(body.departureDate) ||
        body.departureDate < today ||
        body.departureDate > latestTravelDate ||
        (body.tripType === "round-trip" &&
          (!body.returnDate ||
            !isDate(body.returnDate) ||
            body.returnDate <= body.departureDate ||
            body.returnDate > latestTravelDate)) ||
        (body.tripType === "one-way" && body.returnDate !== undefined))) ||
    body.travelers < 1 ||
    body.travelers > 9 ||
    !getCabinCode(body.cabin)
  ) {
    return NextResponse.json(
      { error: "The flight dates or traveler details are invalid." },
      { status: 400 },
    );
  }

  try {
    let offers: FlightOffer[];
    let searchedDates: string[];
    const currency = body.currency ?? "USD";
    if (segments) {
      offers = await getMultiCityOffers(body, segments, currency);
      searchedDates = segments.map((segment) => segment.departureDate);
    } else {
      const originLocationCode = body.includeNearbyAirports
        ? body.originCityCode!
        : body.originCode!;
      const destinationLocationCode = body.includeNearbyAirports
        ? body.destinationCityCode!
        : body.destinationCode!;
      if (originLocationCode === destinationLocationCode) {
        return NextResponse.json(
          { error: "Choose different origin and destination locations." },
          { status: 400 },
        );
      }

      const offsets = body.flexibleDates
        ? [-3, -2, -1, 0, 1, 2, 3]
        : [0];
      const dates = offsets
        .map((offset) => ({
          departure: shiftDate(body.departureDate!, offset),
          returnDate:
            body.tripType === "round-trip" && body.returnDate
              ? shiftDate(body.returnDate, offset)
              : undefined,
        }))
        .filter(
          (datesForOffset) =>
            datesForOffset.departure >= today &&
            datesForOffset.departure <= latestTravelDate &&
            (!datesForOffset.returnDate ||
              datesForOffset.returnDate <= latestTravelDate),
        );
      if (dates.length === 0) {
        return NextResponse.json(
          {
            error:
              "No valid departure dates are available in this search window.",
          },
          { status: 400 },
        );
      }

      offers = (
        await Promise.all(
          dates.map((datesForOffset) =>
            getOffers(
              body,
              originLocationCode,
              destinationLocationCode,
              datesForOffset.departure,
              datesForOffset.returnDate,
              currency,
            ),
          ),
        )
      ).flat();
      searchedDates = dates.map((flightDate) => flightDate.departure);
    }
    const uniqueOffers = new Map<string, FlightOffer>();
    for (const offer of offers) {
      const key = `${offer.id}:${offer.legs.map((leg) => leg.departureAt).join(",")}`;
      uniqueOffers.set(key, offer);
    }
    const flights = [...uniqueOffers.values()]
      .sort((first, second) => first.price - second.price)
      .slice(0, 100);
    return NextResponse.json(
      {
        flights,
        searchedDates,
        searchMode:
          process.env.AMADEUS_ENV?.trim() === "production"
            ? "production"
            : "test",
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof FlightProviderError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    }
    throw error;
  }
}
