import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getStayBySlug } from "../../../../data/stays";
import { getSessionAccount } from "../../../../lib/accountStore";
import { getIdentityVerification } from "../../../../lib/identityStore";
import {
  getApprovedPartnerPropertyForAccount,
  getPartnerHostDashboard,
} from "../../../../lib/partnerApplicationStore";
import {
  getManagedStayInventoryRange,
  setManagedStayInventoryRange,
  validateStayInventoryRange,
} from "../../../../lib/inventoryStore";
import { isRecord } from "../../../../lib/supportValidation";

export const runtime = "nodejs";

async function getHostProperty(propertyId: string) {
  const cookieStore = await cookies();
  const account = await getSessionAccount(
    cookieStore.get("roamora_session")?.value,
  );
  if (!account) return { account: undefined, property: undefined };
  const property = await getApprovedPartnerPropertyForAccount(
    account.id,
    propertyId,
  );
  const identity = await getIdentityVerification(account.id);
  return { account, property, identity };
}

export async function GET(request: Request) {
  const cookieStore = await cookies();
  const account = await getSessionAccount(
    cookieStore.get("roamora_session")?.value,
  );
  if (!account) {
    return NextResponse.json(
      { error: "Sign in to access the host dashboard." },
      { status: 401 },
    );
  }

  const url = new URL(request.url);
  const propertyId = url.searchParams.get("propertyId");
  const fromDate = url.searchParams.get("fromDate");
  const throughDate = url.searchParams.get("throughDate");
  if (!propertyId || !fromDate || !throughDate) {
    return NextResponse.json(
      { dashboard: await getPartnerHostDashboard(account.id) },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const property = await getApprovedPartnerPropertyForAccount(
    account.id,
    propertyId,
  );
  if (!property?.staySlug) {
    return NextResponse.json(
      { error: "Property not found or not mapped to a catalog stay." },
      { status: 404 },
    );
  }
  const stay = getStayBySlug(property.staySlug);
  if (!stay || !validateStayInventoryRange(fromDate, throughDate)) {
    return NextResponse.json(
      { error: "Choose a valid future date range of up to 90 days." },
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

  const propertyId =
    typeof body.propertyId === "string" ? body.propertyId : "";
  const { account, property, identity } = await getHostProperty(propertyId);
  if (!account) {
    return NextResponse.json(
      { error: "Sign in to manage host inventory." },
      { status: 401 },
    );
  }
  if (!property?.staySlug) {
    return NextResponse.json(
      { error: "Property not found or not mapped to a catalog stay." },
      { status: 404 },
    );
  }
  if (identity?.status !== "verified") {
    return NextResponse.json(
      { error: "Complete staff-reviewed identity verification before changing partner inventory." },
      { status: 403 },
    );
  }

  const stay = getStayBySlug(property.staySlug);
  const fromDate = typeof body.fromDate === "string" ? body.fromDate : "";
  const throughDate =
    typeof body.throughDate === "string" ? body.throughDate : "";
  const roomCount = body.roomCount;
  const nightlyRate = body.nightlyRate;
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
      { error: "Enter a valid future range, room count, and USD nightly rate." },
      { status: 400 },
    );
  }

  const result = await setManagedStayInventoryRange({
    staySlug: stay.slug,
    fromDate,
    throughDate,
    roomCount,
    nightlyRate,
    actorType: "account",
    actorId: account.id,
  });
  if (result.blockedDays > 0) {
    return NextResponse.json(
      {
        error:
          "Inventory cannot be reduced below active holds and confirmed bookings.",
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
