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
};

export type FlightSearchSegment = {
  originCode: string;
  originCityCode: string;
  destinationCode: string;
  destinationCityCode: string;
  departureDate: string;
};
