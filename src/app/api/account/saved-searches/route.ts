import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  addSavedSearch,
  getSessionAccount,
  removeSavedSearch,
} from "../../../../lib/accountStore";

export const runtime = "nodejs";

async function getAccount() {
  const cookieStore = await cookies();
  return getSessionAccount(cookieStore.get("roamora_session")?.value);
}

function isSavedSearchInput(
  value: unknown,
): value is {
  destination: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  rooms: number;
  propertyType: string;
} {
  if (!value || typeof value !== "object") return false;
  const input = value as Record<string, unknown>;
  return (
    typeof input.destination === "string" &&
    typeof input.checkIn === "string" &&
    typeof input.checkOut === "string" &&
    typeof input.guests === "number" &&
    typeof input.rooms === "number" &&
    typeof input.propertyType === "string"
  );
}

export async function POST(request: Request) {
  const account = await getAccount();
  if (!account) {
    return NextResponse.json(
      { error: "Sign in to save a search." },
      { status: 401 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "The request contains invalid JSON." },
      { status: 400 },
    );
  }

  if (!isSavedSearchInput(body)) {
    return NextResponse.json(
      { error: "The saved search fields are invalid." },
      { status: 400 },
    );
  }

  const updated = await addSavedSearch(account.id, body);
  return NextResponse.json(
    { savedSearches: updated?.savedSearches ?? [] },
    { status: 201 },
  );
}

export async function DELETE(request: Request) {
  const account = await getAccount();
  if (!account) {
    return NextResponse.json(
      { error: "Sign in to remove a saved search." },
      { status: 401 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "The request contains invalid JSON." },
      { status: 400 },
    );
  }

  const searchId =
    body && typeof body === "object"
      ? (body as Record<string, unknown>).searchId
      : undefined;
  if (typeof searchId !== "string") {
    return NextResponse.json(
      { error: "A saved search is required." },
      { status: 400 },
    );
  }

  const updated = await removeSavedSearch(account.id, searchId);
  return NextResponse.json({ savedSearches: updated?.savedSearches ?? [] });
}
