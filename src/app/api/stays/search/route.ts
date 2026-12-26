import { NextResponse } from "next/server";
import { stayInventory } from "../../../../data/stays";
import type { PropertyType } from "../../../../data/stays";
import {
  getStayWindowAvailability,
  validateStayDates,
} from "../../../../lib/inventoryStore";
import type { AvailabilityWindow } from "../../../../lib/inventoryStore";

export const runtime = "nodejs";

const propertyTypes: PropertyType[] = [
  "Hotel",
  "Apartment",
  "Villa",
  "House",
  "Cabin",
  "Room",
];

function addDays(value: string, days: number) {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function normalizeLocation(value: string) {
  return value.toLocaleLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "The stay search request contains invalid JSON." },
      { status: 400 },
    );
  }

  const input =
    body && typeof body === "object"
      ? (body as Record<string, unknown>)
      : undefined;
  const destination = input?.destination;
  const checkIn = input?.checkIn;
  const checkOut = input?.checkOut;
  const guests = input?.guests;
  const rooms = input?.rooms;
  const propertyType = input?.propertyType;
  const flexibleDates = input?.flexibleDates;

  if (
    typeof destination !== "string" ||
    destination.trim().length === 0 ||
    destination.trim().length > 100 ||
    typeof checkIn !== "string" ||
    typeof checkOut !== "string" ||
    !validateStayDates(checkIn, checkOut) ||
    typeof guests !== "number" ||
    !Number.isInteger(guests) ||
    guests < 1 ||
    guests > 6 ||
    typeof rooms !== "number" ||
    !Number.isInteger(rooms) ||
    rooms < 1 ||
    rooms > 4 ||
    typeof propertyType !== "string" ||
    (propertyType !== "All" &&
      !propertyTypes.some((type) => type === propertyType)) ||
    typeof flexibleDates !== "boolean"
  ) {
    return NextResponse.json(
      { error: "Enter a valid destination, stay, guest count, and room count." },
      { status: 400 },
    );
  }

  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const checkInDate = new Date(`${checkIn}T00:00:00Z`);
  const nights =
    (new Date(`${checkOut}T00:00:00Z`).getTime() - checkInDate.getTime()) /
    86_400_000;
  if (
    checkInDate < today ||
    nights > 90 ||
    (flexibleDates && nights + 6 > 90)
  ) {
    return NextResponse.json(
      { error: "Choose future dates for a stay of 90 nights or fewer." },
      { status: 400 },
    );
  }

  const normalizedDestination = normalizeLocation(destination);
  const destinationTerms = normalizedDestination
    .split(" ")
    .filter((term) => term && term !== "anywhere");
  const stays = stayInventory.filter((stay) => {
    const matchesDestination =
      normalizedDestination.includes("anywhere") ||
      destinationTerms.every((term) =>
        normalizeLocation(stay.location).includes(term),
      );
    return (
      matchesDestination &&
      guests <= stay.capacity &&
      (propertyType === "All" || stay.type === propertyType)
    );
  });

  if (stays.length === 0) {
    return NextResponse.json(
      { matches: [] },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const offsets = flexibleDates ? [0, -1, 1, -2, 2, -3, 3] : [0];
  const windows: AvailabilityWindow[] = offsets
    .map((offset) => ({
      offset,
      checkIn: addDays(checkIn, offset),
      checkOut: addDays(checkOut, offset),
    }))
    .filter((window) => {
      return (
        new Date(`${window.checkIn}T00:00:00Z`) >= today &&
        validateStayDates(window.checkIn, window.checkOut)
      );
    });

  const availability = await getStayWindowAvailability(
    stays.map((stay) => ({
      staySlug: stay.slug,
      defaultRate: stay.price,
    })),
    windows,
  );
  const matches = stays.flatMap((stay) => {
    const match = windows
      .map((window) =>
        availability.find(
          (item) =>
            item.staySlug === stay.slug && item.offset === window.offset,
        ),
      )
      .find((item) => item && item.availableRooms >= rooms);
    return match ? [match] : [];
  });

  return NextResponse.json(
    { matches },
    { headers: { "Cache-Control": "no-store" } },
  );
}
