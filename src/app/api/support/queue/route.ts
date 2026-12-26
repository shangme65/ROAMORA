import { NextResponse } from "next/server";
import { hasSupportStaffAccess } from "../../../../lib/supportAuth";
import { getSupportQueue } from "../../../../lib/supportStore";

export const runtime = "nodejs";

export async function GET(request: Request) {
  if (!hasSupportStaffAccess(request)) {
    return NextResponse.json(
      { error: "A valid support staff key is required." },
      { status: 401 },
    );
  }

  return NextResponse.json(
    { tickets: await getSupportQueue() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
