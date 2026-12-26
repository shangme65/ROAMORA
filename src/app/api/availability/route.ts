import { NextResponse } from "next/server";
import {
  createAvailabilityHold,
  getAvailability,
  getStayNightlyRates,
  releaseAvailabilityHold,
  validateStayDates,
} from "../../../lib/inventoryStore";
import { getStayBySlug } from "../../../data/stays";
import { getAverageNightlyRate } from "../../../lib/stayPricing";

export const runtime = "nodejs";

function isBookableRange(checkIn: string, checkOut: string) {
  if (!validateStayDates(checkIn, checkOut)) return false;
  const checkInDate = new Date(`${checkIn}T00:00:00Z`);
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const nights =
    (new Date(`${checkOut}T00:00:00Z`).getTime() - checkInDate.getTime()) /
    86_400_000;
  return checkInDate >= today && nights <= 90;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const staySlug = url.searchParams.get("staySlug");
  const checkIn = url.searchParams.get("checkIn");
  const checkOut = url.searchParams.get("checkOut");
  const rooms = Number(url.searchParams.get("rooms") ?? "1");
  const stay = staySlug ? getStayBySlug(staySlug) : undefined;

  if (
    !stay ||
    !checkIn ||
    !checkOut ||
    !isBookableRange(checkIn, checkOut) ||
    !Number.isInteger(rooms) ||
    rooms < 1 ||
    rooms > 4
  ) {
    return NextResponse.json(
      { error: "Stay, dates, and room count are required." },
      { status: 400 },
    );
  }

  const availability = await getAvailability(
    stay.slug,
    checkIn,
    checkOut,
    rooms,
  );
  const nightlyRates = await getStayNightlyRates(
    stay.slug,
    checkIn,
    checkOut,
    stay.price,
  );
  return NextResponse.json(
    {
      staySlug,
      checkIn,
      checkOut,
      rooms,
      ...availability,
      nightlyRates,
      averageNightlyRate: getAverageNightlyRate(nightlyRates),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "The availability request contains invalid JSON." },
      { status: 400 },
    );
  }

  const input =
    body && typeof body === "object"
      ? (body as Record<string, unknown>)
      : undefined;
  const staySlug = input?.staySlug;
  const checkIn = input?.checkIn;
  const checkOut = input?.checkOut;
  const rooms = input?.rooms;

  if (
    typeof staySlug !== "string" ||
    !getStayBySlug(staySlug) ||
    typeof checkIn !== "string" ||
    typeof checkOut !== "string" ||
    !isBookableRange(checkIn, checkOut) ||
    typeof rooms !== "number" ||
    !Number.isInteger(rooms) ||
    rooms < 1 ||
    rooms > 4
  ) {
    return NextResponse.json(
      { error: "A valid stay, date range, and room count are required." },
      { status: 400 },
    );
  }

  const hold = await createAvailabilityHold({
    staySlug,
    checkIn,
    checkOut,
    rooms,
  });
  if (!hold) {
    return NextResponse.json(
      { error: "Those dates are no longer available." },
      { status: 409 },
    );
  }

  return NextResponse.json(
    { hold },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}

export async function DELETE(request: Request) {
  const url = new URL(request.url);
  const holdId = url.searchParams.get("holdId");
  if (!holdId) {
    return NextResponse.json(
      { error: "A hold ID is required." },
      { status: 400 },
    );
  }

  await releaseAvailabilityHold(holdId);
  return NextResponse.json({ released: true });
}
