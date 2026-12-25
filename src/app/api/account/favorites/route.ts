import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  addFavorite,
  getSessionAccount,
  removeFavorite,
} from "../../../../lib/accountStore";
import { getStayBySlug } from "../../../../data/stays";

export const runtime = "nodejs";

async function getAccount() {
  const cookieStore = await cookies();
  return getSessionAccount(cookieStore.get("roamora_session")?.value);
}

export async function POST(request: Request) {
  const account = await getAccount();
  if (!account) {
    return NextResponse.json(
      { error: "Sign in to save a favorite." },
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

  const staySlug =
    body && typeof body === "object"
      ? (body as Record<string, unknown>).staySlug
      : undefined;
  if (typeof staySlug !== "string" || !getStayBySlug(staySlug)) {
    return NextResponse.json(
      { error: "A valid stay is required." },
      { status: 400 },
    );
  }

  const updated = await addFavorite(account.id, staySlug);
  return NextResponse.json({ favorites: updated?.favorites ?? [] });
}

export async function DELETE(request: Request) {
  const account = await getAccount();
  if (!account) {
    return NextResponse.json(
      { error: "Sign in to remove a favorite." },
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

  const staySlug =
    body && typeof body === "object"
      ? (body as Record<string, unknown>).staySlug
      : undefined;
  if (typeof staySlug !== "string") {
    return NextResponse.json(
      { error: "A stay is required." },
      { status: 400 },
    );
  }

  const updated = await removeFavorite(account.id, staySlug);
  return NextResponse.json({ favorites: updated?.favorites ?? [] });
}
