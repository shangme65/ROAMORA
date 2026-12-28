import { NextResponse } from "next/server";
import { duffelGet, FlightProviderError } from "../../../../lib/duffel";
import type { FlightLocation } from "../../../../types/flights";

export const runtime = "nodejs";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function GET(request: Request) {
  const keyword = new URL(request.url).searchParams.get("keyword")?.trim();
  if (!keyword || keyword.length < 2 || keyword.length > 80) {
    return NextResponse.json({ error: "Enter at least two characters to search airports." }, { status: 400 });
  }
  try {
    const payload = await duffelGet("/places/suggestions", { name: keyword });
    if (!isRecord(payload) || !Array.isArray(payload.data)) throw new FlightProviderError("Duffel returned invalid location data.", 502);
    const locations: FlightLocation[] = [];
    for (const place of payload.data) {
      if (!isRecord(place) || typeof place.iata_code !== "string" || !/^[A-Z]{3}$/.test(place.iata_code)) continue;
      const cityCode = typeof place.iata_city_code === "string" && /^[A-Z]{3}$/.test(place.iata_city_code) ? place.iata_city_code : place.iata_code;
      const name = typeof place.name === "string" ? place.name : place.iata_code;
      const cityName = typeof place.city_name === "string" ? place.city_name : "";
      const countryCode = typeof place.iata_country_code === "string" ? place.iata_country_code : "";
      const subtype = place.type === "city" ? "CITY" : "AIRPORT";
      locations.push({ code: place.iata_code, cityCode, name, cityName, countryName: countryCode, detailedName: cityName ? `${name}, ${cityName}` : name, subtype });
    }
    return NextResponse.json({ locations }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof FlightProviderError) return NextResponse.json({ error: error.message }, { status: error.status });
    throw error;
  }
}
