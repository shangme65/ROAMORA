import { NextResponse } from "next/server";
import { getStayBySlug } from "../../../../data/stays";
import {
  getManagedStayInventoryRange,
  setManagedStayInventoryRange,
  validateStayInventoryRange,
} from "../../../../lib/inventoryStore";
import { hasSupportStaffAccess } from "../../../../lib/supportAuth";
import { isRecord } from "../../../../lib/supportValidation";

export const runtime = "nodejs";

export async function GET(request: Request) {
  if (!hasSupportStaffAccess(request)) {
    return NextResponse.json(
      { error: "A valid support staff key is required." },
      { status: 401 },
    );
  }

  const url = new URL(request.url);
  const staySlug = url.searchParams.get("staySlug");
  const fromDate = url.searchParams.get("fromDate");
  const throughDate = url.searchParams.get("throughDate");
  const stay = staySlug ? getStayBySlug(staySlug) : undefined;
  if (
    !stay ||
    !fromDate ||
    !throughDate ||
    !validateStayInventoryRange(fromDate, throughDate)
  ) {
    return NextResponse.json(
      { error: "Choose a stay and a future date range of up to 90 days." },
      { status: 400 },
    );
  }

  return NextResponse.json(
    {
      days: await getManagedStayInventoryRange({
        staySlug: stay.slug,
        fromDate,
        throughDate,
        defaultRate: stay.price,
      }),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  if (!hasSupportStaffAccess(request)) {
    return NextResponse.json(
      { error: "A valid support staff key is required." },
      { status: 401 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "The inventory update contains invalid JSON." },
      { status: 400 },
    );
  }

  if (!isRecord(body)) {
    return NextResponse.json(
      { error: "Enter valid inventory details." },
      { status: 400 },
    );
  }

  const staySlug =
    typeof body.staySlug === "string" ? body.staySlug : "";
  const fromDate = typeof body.fromDate === "string" ? body.fromDate : "";
  const throughDate =
    typeof body.throughDate === "string" ? body.throughDate : "";
  const roomCount = body.roomCount;
  const nightlyRate = body.nightlyRate;
  const stay = getStayBySlug(staySlug);
  if (
    !stay ||
    !validateStayInventoryRange(fromDate, throughDate) ||
    typeof roomCount !== "number" ||
    !Number.isInteger(roomCount) ||
    roomCount < 0 ||
    roomCount > 1000 ||
    typeof nightlyRate !== "number" ||
    !Number.isFinite(nightlyRate) ||
    nightlyRate < 0.01 ||
    nightlyRate > 100_000
  ) {
    return NextResponse.json(
      { error: "Enter a stay, a future range, a valid room count, and a USD nightly rate." },
      { status: 400 },
    );
  }

  const result = await setManagedStayInventoryRange({
    staySlug,
    fromDate,
    throughDate,
    roomCount,
    nightlyRate,
  });
  if (result.blockedDays > 0) {
    return NextResponse.json(
      {
        error:
          "Inventory cannot be reduced below active holds and confirmed bookings on selected dates.",
        blockedDays: result.blockedDays,
      },
      { status: 409 },
    );
  }

  return NextResponse.json(
    { updatedDays: result.updatedDays },
    { headers: { "Cache-Control": "no-store" } },
  );
}
