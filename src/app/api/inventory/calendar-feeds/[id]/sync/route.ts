import { NextResponse } from "next/server";
import {
  getStayCalendarFeed,
  markStayCalendarFeedSyncFailed,
  replaceStayCalendarEvents,
} from "../../../../../../lib/calendarStore";
import { downloadICalendarFeed } from "../../../../../../lib/calendarSync";
import { parseICalendar } from "../../../../../../lib/icalendar";
import type { ICalendarEvent } from "../../../../../../lib/icalendar";
import { hasSupportStaffAccess } from "../../../../../../lib/supportAuth";
import { isUuid } from "../../../../../../lib/supportValidation";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!hasSupportStaffAccess(request)) {
    return NextResponse.json(
      { error: "A valid support staff key is required." },
      { status: 401 },
    );
  }

  const { id } = await params;
  if (!isUuid(id)) {
    return NextResponse.json(
      { error: "Choose a valid calendar feed to synchronize." },
      { status: 400 },
    );
  }
  const feed = await getStayCalendarFeed(id);
  if (!feed) {
    return NextResponse.json(
      { error: "The calendar feed no longer exists." },
      { status: 404 },
    );
  }

  let events: ICalendarEvent[];
  try {
    const calendar = await downloadICalendarFeed(feed.url);
    events = parseICalendar(calendar);
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "The calendar feed could not be synchronized.";
    await markStayCalendarFeedSyncFailed(feed.id, message);
    return NextResponse.json(
      { error: message },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }

  const importedEvents = await replaceStayCalendarEvents({
    feedId: feed.id,
    events,
  });
  return NextResponse.json(
    {
      importedEvents,
      syncedAt: new Date().toISOString(),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
