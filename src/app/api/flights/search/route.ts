import { NextResponse } from "next/server";
import { duffelPost, FlightProviderError, signFlightOffer } from "../../../../lib/duffel";
import type { FlightLeg, FlightOffer, FlightSearchSegment } from "../../../../types/flights";
import { isFlightCurrency, type FlightCurrency } from "../../../../types/flights";
import { estimateOfferEmissionsKg } from "../../../../lib/flightEmissions";

export const runtime = "nodejs";

type SearchInput = {
  originCode?: string; originCityCode?: string; destinationCode?: string; destinationCityCode?: string;
  departureDate?: string; returnDate?: string; travelers: number; cabin: string; tripType: string;
  flexibleDates: boolean; includeNearbyAirports: boolean; currency?: FlightCurrency; segments?: FlightSearchSegment[];
};
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isCode = (value: unknown): value is string => typeof value === "string" && /^[A-Z]{3}$/.test(value);
const isDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
const shiftDate = (value: string, days: number) => { const date = new Date(`${value}T00:00:00Z`); date.setUTCDate(date.getUTCDate() + days); return date.toISOString().slice(0, 10); };
const cabinCode = (cabin: string) => ({ Economy: "economy", "Premium economy": "premium_economy", Business: "business", First: "first" })[cabin as "Economy"];

function parseOffer(value: unknown, currency: FlightCurrency, cabin: string): FlightOffer {
  if (!isRecord(value) || typeof value.id !== "string" || !Array.isArray(value.slices) || !value.slices.length) throw new FlightProviderError("Duffel returned an invalid flight offer.", 502);
  const price = Number(value.total_amount);
  const actualCurrency = value.total_currency;
  const owner = isRecord(value.owner) ? value.owner : {};
  const airlineCode = typeof owner.iata_code === "string" && /^[A-Z0-9]{2}$/.test(owner.iata_code) ? owner.iata_code : "XX";
  const airline = typeof owner.name === "string" ? owner.name : airlineCode;
  if (!Number.isFinite(price) || price <= 0 || actualCurrency !== currency) throw new FlightProviderError("Duffel returned an invalid fare amount.", 502);
  const legs: FlightLeg[] = value.slices.map((slice): FlightLeg => {
    if (!isRecord(slice) || !Array.isArray(slice.segments) || !slice.segments.length) throw new FlightProviderError("Duffel returned an invalid itinerary.", 502);
    const first = slice.segments[0]; const last = slice.segments[slice.segments.length - 1];
    const origin = isRecord(first) && isRecord(first.origin) ? first.origin.iata_code : undefined;
    const destination = isRecord(last) && isRecord(last.destination) ? last.destination.iata_code : undefined;
    const departureAt = isRecord(first) ? first.departing_at : undefined; const arrivalAt = isRecord(last) ? last.arriving_at : undefined;
    const start = typeof departureAt === "string" ? Date.parse(departureAt) : NaN; const end = typeof arrivalAt === "string" ? Date.parse(arrivalAt) : NaN;
    if (!isCode(origin) || !isCode(destination) || typeof departureAt !== "string" || typeof arrivalAt !== "string" || !Number.isFinite(start) || !Number.isFinite(end) || end <= start) throw new FlightProviderError("Duffel returned incomplete flight details.", 502);
    return { originCode: origin, destinationCode: destination, departureAt, arrivalAt, durationMinutes: Math.round((end - start) / 60_000), stops: Math.max(0, slice.segments.length - 1) };
  });
  const emissionsCabin = cabin === "premium_economy" || cabin === "business" || cabin === "first" ? cabin : "economy";
  return { id: value.id, airline, airlineCode, legs, price, currency, bookingToken: signFlightOffer(value), estimatedEmissionsKgPerPassenger: estimateOfferEmissionsKg(value, emissionsCabin) };
}

async function search(slices: Array<{ origin: string; destination: string; departure_date: string }>, travelers: number, cabin: string, currency: FlightCurrency) {
  const payload = await duffelPost("/air/offer_requests?return_offers=true&supplier_timeout=10000", { data: { slices, passengers: Array.from({ length: travelers }, () => ({ type: "adult" })), cabin_class: cabin, max_connections: 2 } });
  if (!isRecord(payload) || !isRecord(payload.data) || !Array.isArray(payload.data.offers)) throw new FlightProviderError("Duffel returned invalid offer data.", 502);
  return payload.data.offers.map((offer) => parseOffer(offer, currency, cabin));
}

export async function POST(request: Request) {
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "The flight search request contains invalid JSON." }, { status: 400 }); }
  if (!isRecord(body) || !Number.isInteger(body.travelers) || (body.travelers as number) < 1 || (body.travelers as number) > 9 || typeof body.cabin !== "string" || !cabinCode(body.cabin) || typeof body.tripType !== "string" || typeof body.flexibleDates !== "boolean" || typeof body.includeNearbyAirports !== "boolean" || (body.currency !== undefined && !isFlightCurrency(body.currency))) return NextResponse.json({ error: "Provide valid locations, dates, travelers, and cabin class." }, { status: 400 });
  const input = body as unknown as SearchInput;
  const today = new Date().toISOString().slice(0, 10); const maxDate = shiftDate(today, 365); const currency = input.currency ?? "USD";
  try {
    let dates: string[]; let slices: Array<{ origin: string; destination: string; departure_date: string }>;
    if (input.tripType === "multi-city") {
      if (!Array.isArray(input.segments) || input.segments.length < 2 || input.segments.length > 6 || input.flexibleDates) return NextResponse.json({ error: "Multi-city trips need 2–6 dated routes." }, { status: 400 });
      const segments = input.segments;
      if (segments.some((s, i) => !isCode(s.originCode) || !isCode(s.destinationCode) || !isDate(s.departureDate) || s.departureDate < today || s.departureDate > maxDate || (i > 0 && s.departureDate < segments[i - 1].departureDate))) return NextResponse.json({ error: "Multi-city trip dates or locations are invalid." }, { status: 400 });
      dates = segments.map((s) => s.departureDate);
      slices = segments.map((s) => ({ origin: input.includeNearbyAirports ? s.originCityCode : s.originCode, destination: input.includeNearbyAirports ? s.destinationCityCode : s.destinationCode, departure_date: s.departureDate }));
    } else {
      if (input.tripType !== "one-way" && input.tripType !== "round-trip") return NextResponse.json({ error: "Choose a one-way, round-trip, or multi-city journey." }, { status: 400 });
      if (!isCode(input.originCode) || !isCode(input.destinationCode) || !input.departureDate || !isDate(input.departureDate) || input.departureDate < today || input.departureDate > maxDate || (input.tripType === "round-trip" && (!input.returnDate || !isDate(input.returnDate) || input.returnDate <= input.departureDate || input.returnDate > maxDate))) return NextResponse.json({ error: "The flight dates or locations are invalid." }, { status: 400 });
      const offsets = input.flexibleDates ? [-3, -2, -1, 0, 1, 2, 3] : [0];
      const datePairs = offsets.map((offset) => ({ departure: shiftDate(input.departureDate!, offset), returning: input.tripType === "round-trip" ? shiftDate(input.returnDate!, offset) : undefined })).filter((d) => d.departure >= today && d.departure <= maxDate && (!d.returning || d.returning <= maxDate));
      dates = datePairs.map((d) => d.departure);
      const results = await Promise.all(datePairs.map((d) => search([{ origin: input.includeNearbyAirports ? input.originCityCode! : input.originCode!, destination: input.includeNearbyAirports ? input.destinationCityCode! : input.destinationCode!, departure_date: d.departure }, ...(d.returning ? [{ origin: input.includeNearbyAirports ? input.destinationCityCode! : input.destinationCode!, destination: input.includeNearbyAirports ? input.originCityCode! : input.originCode!, departure_date: d.returning }] : [])], input.travelers, cabinCode(input.cabin)!, currency)));
      const flights = results.flat().sort((a, b) => a.price - b.price).slice(0, 100);
      return NextResponse.json({ flights, searchedDates: dates, searchMode: process.env.DUFFEL_ACCESS_TOKEN?.startsWith("duffel_live_") ? "production" : "test" }, { headers: { "Cache-Control": "no-store" } });
    }
    const flights = (await search(slices, input.travelers, cabinCode(input.cabin)!, currency)).sort((a, b) => a.price - b.price).slice(0, 100);
    return NextResponse.json({ flights, searchedDates: dates, searchMode: process.env.DUFFEL_ACCESS_TOKEN?.startsWith("duffel_live_") ? "production" : "test" }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof FlightProviderError) return NextResponse.json({ error: error.message }, { status: error.status });
    throw error;
  }
}
