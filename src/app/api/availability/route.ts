import { NextResponse } from "next/server";
import {
  createAvailabilityHold,
  getAvailability,
  releaseAvailabilityHold,
} from "../../../lib/inventoryStore";
import { getStayBySlug } from "../../../data/stays";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const staySlug = url.searchParams.get("staySlug");
  const checkIn = url.searchParams.get("checkIn");
  const checkOut = url.searchParams.get("checkOut");
  const rooms = Number(url.searchParams.get("rooms") ?? "1");

  if (
    !staySlug ||
    !getStayBySlug(staySlug) ||
    !checkIn ||
    !checkOut ||
    !Number.isInteger(rooms)
  ) {
    return NextResponse.json(
      { error: "Stay, dates, and room count are required." },
      { status: 400 },
    );
  }

  const availability = await getAvailability(
    staySlug,
    checkIn,
    checkOut,
    rooms,
  );
  return NextResponse.json(
    { staySlug, checkIn, checkOut, rooms, ...availability },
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
    typeof rooms !== "number" ||
    !Number.isInteger(rooms) ||
    rooms < 1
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
