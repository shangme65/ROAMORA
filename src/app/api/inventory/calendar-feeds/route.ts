import { NextResponse } from "next/server";
import { getStayBySlug } from "../../../../data/stays";
import {
  createStayCalendarFeed,
  deleteStayCalendarFeed,
  getStayCalendarFeeds,
} from "../../../../lib/calendarStore";
import { validateICalendarFeedUrl } from "../../../../lib/icalendar";
import { hasSupportStaffAccess } from "../../../../lib/supportAuth";
import { isRecord, isUuid } from "../../../../lib/supportValidation";

export const runtime = "nodejs";

export async function GET(request: Request) {
  if (!hasSupportStaffAccess(request)) {
    return NextResponse.json(
      { error: "A valid support staff key is required." },
      { status: 401 },
    );
  }

  const staySlug = new URL(request.url).searchParams.get("staySlug");
  if (!staySlug || !getStayBySlug(staySlug)) {
    return NextResponse.json(
      { error: "Choose a public stay to view its calendar feeds." },
      { status: 400 },
    );
  }
  return NextResponse.json(
    { feeds: await getStayCalendarFeeds(staySlug) },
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
      { error: "The calendar feed request contains invalid JSON." },
      { status: 400 },
    );
  }
  if (!isRecord(body)) {
    return NextResponse.json(
      { error: "Enter valid calendar feed details." },
      { status: 400 },
    );
  }

  const staySlug = typeof body.staySlug === "string" ? body.staySlug : "";
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const url = typeof body.url === "string" ? body.url.trim() : "";
  if (
    !getStayBySlug(staySlug) ||
    name.length < 2 ||
    name.length > 100 ||
    !validateICalendarFeedUrl(url)
  ) {
    return NextResponse.json(
      {
        error:
          "Enter a feed name and a public HTTPS iCalendar URL on port 443.",
      },
      { status: 400 },
    );
  }

  const feed = await createStayCalendarFeed({ staySlug, name, url });
  if (!feed) {
    return NextResponse.json(
      { error: "That calendar feed is already connected to this stay." },
      { status: 409 },
    );
  }
  return NextResponse.json(
    { feed },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}

export async function DELETE(request: Request) {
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
      { error: "The calendar feed request contains invalid JSON." },
      { status: 400 },
    );
  }
  const feedId =
    isRecord(body) && isUuid(body.feedId) ? body.feedId : undefined;
  if (!feedId) {
    return NextResponse.json(
      { error: "Choose a valid calendar feed to remove." },
      { status: 400 },
    );
  }

  const deleted = await deleteStayCalendarFeed(feedId);
  if (!deleted) {
    return NextResponse.json(
      { error: "The calendar feed no longer exists." },
      { status: 404 },
    );
  }
  return NextResponse.json(
    { deleted: true },
    { headers: { "Cache-Control": "no-store" } },
  );
}
