import { NextResponse } from "next/server";
import { FlightProviderError, getAmadeusJson } from "../../../../lib/amadeus";
import type { FlightLocation } from "../../../../types/flights";

export const runtime = "nodejs";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function GET(request: Request) {
  const keyword = new URL(request.url).searchParams.get("keyword")?.trim();
  if (!keyword || keyword.length < 2 || keyword.length > 80) {
    return NextResponse.json(
      { error: "Enter at least two characters to search airports." },
      { status: 400 },
    );
  }

  try {
    const payload = await getAmadeusJson("/v1/reference-data/locations", {
      subType: "CITY,AIRPORT",
      keyword,
      "page[limit]": "10",
      view: "FULL",
    });
    if (!isRecord(payload) || !Array.isArray(payload.data)) {
      throw new FlightProviderError(
        "The flight search provider returned invalid location data.",
        502,
      );
    }

    const locations: FlightLocation[] = [];
    for (const value of payload.data) {
      if (!isRecord(value)) continue;
      const address = isRecord(value.address) ? value.address : {};
      if (
        typeof value.iataCode !== "string" ||
        !/^[A-Z]{3}$/.test(value.iataCode) ||
        (value.subType !== "CITY" && value.subType !== "AIRPORT")
      ) {
        continue;
      }
      const cityCode =
        typeof address.cityCode === "string" &&
        /^[A-Z]{3}$/.test(address.cityCode)
          ? address.cityCode
          : value.iataCode;
      locations.push({
        code: value.iataCode,
        cityCode,
        name:
          typeof value.name === "string" ? value.name : value.iataCode,
        cityName:
          typeof address.cityName === "string"
            ? address.cityName
            : "",
        countryName:
          typeof address.countryName === "string"
            ? address.countryName
            : "",
        detailedName:
          typeof value.detailedName === "string"
            ? value.detailedName
            : value.iataCode,
        subtype: value.subType,
      });
    }

    return NextResponse.json(
      { locations },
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
