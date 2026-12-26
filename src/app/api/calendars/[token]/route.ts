import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import {
  getConfirmedStayCalendarEvents,
  getStaySlugByCalendarExportToken,
} from "../../../../lib/calendarStore";

export const runtime = "nodejs";

function toICalendarDate(value: string) {
  return value.replace(/-/g, "");
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(token)) {
    return NextResponse.json({ error: "Calendar not found." }, { status: 404 });
  }
  const staySlug = await getStaySlugByCalendarExportToken(token);
  if (!staySlug) {
    return NextResponse.json({ error: "Calendar not found." }, { status: 404 });
  }
  const events = await getConfirmedStayCalendarEvents(staySlug);
  const timestamp = new Date()
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Roamora//Stay Availability//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:Roamora availability",
  ];
  for (const event of events) {
    for (let room = 0; room < event.rooms; room += 1) {
      const uid = createHash("sha256")
        .update(`${token}:${event.id}:${room}`)
        .digest("hex");
      lines.push(
        "BEGIN:VEVENT",
        `UID:${uid}@roamora`,
        `DTSTAMP:${timestamp}`,
        `DTSTART;VALUE=DATE:${toICalendarDate(event.check_in)}`,
        `DTEND;VALUE=DATE:${toICalendarDate(event.check_out)}`,
        "SUMMARY:Unavailable",
        "STATUS:CONFIRMED",
        "TRANSP:OPAQUE",
        "END:VEVENT",
      );
    }
  }
  lines.push("END:VCALENDAR");

  return new Response(`${lines.join("\r\n")}\r\n`, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="roamora-availability.ics"',
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
