export const supportedFlightCurrencies = ["USD", "EUR", "GBP"] as const;

export type FlightCurrency = (typeof supportedFlightCurrencies)[number];

export function isFlightCurrency(value: unknown): value is FlightCurrency {
  return (
    typeof value === "string" &&
    supportedFlightCurrencies.some((currency) => currency === value)
  );
}

export type FlightLocation = {
  code: string;
  cityCode: string;
  name: string;
  cityName: string;
  countryName: string;
  detailedName: string;
  subtype: "AIRPORT" | "CITY";
};

export type FlightLeg = {
  originCode: string;
  destinationCode: string;
  departureAt: string;
  arrivalAt: string;
  durationMinutes: number;
  stops: number;
};

export type FlightOffer = {
  id: string;
  airline: string;
  airlineCode: string;
  legs: FlightLeg[];
  price: number;
  currency: string;
  bookingToken: string;
  estimatedEmissionsKgPerPassenger?: number;
};

export type FlightSearchSegment = {
  originCode: string;
  originCityCode: string;
  destinationCode: string;
  destinationCityCode: string;
  departureDate: string;
};
