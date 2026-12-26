import { NextResponse } from "next/server";
import { getStayBySlug } from "../../../../data/stays";
import {
  getStayCalendarExportToken,
  rotateStayCalendarExportToken,
} from "../../../../lib/calendarStore";
import { hasSupportStaffAccess } from "../../../../lib/supportAuth";
import { isRecord } from "../../../../lib/supportValidation";

export const runtime = "nodejs";

async function getExportUrl(request: Request, staySlug: string) {
  const token = await getStayCalendarExportToken(staySlug);
  return new URL(`/api/calendars/${token}`, request.url).toString();
}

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
      { error: "Choose a public stay to manage its export calendar." },
      { status: 400 },
    );
  }
  return NextResponse.json(
    { url: await getExportUrl(request, staySlug) },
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
      { error: "The calendar export request contains invalid JSON." },
      { status: 400 },
    );
  }
  const staySlug = isRecord(body) ? body.staySlug : undefined;
  if (typeof staySlug !== "string" || !getStayBySlug(staySlug)) {
    return NextResponse.json(
      { error: "Choose a public stay to rotate its export link." },
      { status: 400 },
    );
  }

  const token = await rotateStayCalendarExportToken(staySlug);
  return NextResponse.json(
    { url: new URL(`/api/calendars/${token}`, request.url).toString() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
