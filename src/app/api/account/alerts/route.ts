import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getSessionAccount } from "../../../../lib/accountStore";
import {
  createTravelAlert,
  deleteTravelAlert,
  getTravelAlerts,
} from "../../../../lib/travelAlertStore";
import {
  getAvailability,
  getStayNightlyRates,
  validateStayDates,
} from "../../../../lib/inventoryStore";
import { getStayBySlug } from "../../../../data/stays";
import { getAverageNightlyRate } from "../../../../lib/stayPricing";

export const runtime = "nodejs";

async function getAccount() {
  const cookieStore = await cookies();
  return getSessionAccount(cookieStore.get("roamora_session")?.value);
}

export async function GET() {
  const account = await getAccount();
  if (!account) {
    return NextResponse.json(
      { error: "Sign in to view your travel alerts." },
      { status: 401 },
    );
  }

  const alerts = await getTravelAlerts(account.id);
  return NextResponse.json(
    { alerts },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  const account = await getAccount();
  if (!account) {
    return NextResponse.json(
      { error: "Sign in to create a travel alert." },
      { status: 401 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "The alert request contains invalid JSON." },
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
  const watchPrice = input?.watchPrice;
  const watchAvailability = input?.watchAvailability;
  const stay = typeof staySlug === "string" ? getStayBySlug(staySlug) : undefined;
  const today = new Date().toISOString().slice(0, 10);
  const nights =
    typeof checkIn === "string" && typeof checkOut === "string"
      ? (new Date(`${checkOut}T00:00:00Z`).getTime() -
          new Date(`${checkIn}T00:00:00Z`).getTime()) /
        86_400_000
      : 0;

  if (
    !stay ||
    typeof checkIn !== "string" ||
    typeof checkOut !== "string" ||
    !validateStayDates(checkIn, checkOut) ||
    checkIn < today ||
    nights > 90 ||
    typeof rooms !== "number" ||
    !Number.isInteger(rooms) ||
    rooms < 1 ||
    rooms > 10 ||
    typeof watchPrice !== "boolean" ||
    typeof watchAvailability !== "boolean" ||
    (!watchPrice && !watchAvailability)
  ) {
    return NextResponse.json(
      {
        error:
          "Provide a stay, future dates, rooms, and at least one alert type.",
      },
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
  const alert = await createTravelAlert({
    accountId: account.id,
    staySlug: stay.slug,
    checkIn,
    checkOut,
    rooms,
    watchPrice,
    watchAvailability,
    currentPrice: getAverageNightlyRate(nightlyRates),
    currentlyAvailable: availability.available,
  });
  if (!alert) {
    return NextResponse.json(
      { error: "The travel alert could not be saved." },
      { status: 500 },
    );
  }

  return NextResponse.json(
    { alert },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}

export async function DELETE(request: Request) {
  const account = await getAccount();
  if (!account) {
    return NextResponse.json(
      { error: "Sign in to remove a travel alert." },
      { status: 401 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "The alert request contains invalid JSON." },
      { status: 400 },
    );
  }

  const alertId =
    body && typeof body === "object"
      ? (body as Record<string, unknown>).alertId
      : undefined;
  if (
    typeof alertId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      alertId,
    )
  ) {
    return NextResponse.json(
      { error: "A valid travel alert is required." },
      { status: 400 },
    );
  }

  const deleted = await deleteTravelAlert(account.id, alertId);
  if (!deleted) {
    return NextResponse.json(
      { error: "Travel alert not found." },
      { status: 404 },
    );
  }
  return NextResponse.json({ deleted: true });
}
