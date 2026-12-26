import { NextResponse } from "next/server";
import { getPartnerApplicationQueue } from "../../../../lib/partnerApplicationStore";
import { hasSupportStaffAccess } from "../../../../lib/supportAuth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  if (!hasSupportStaffAccess(request)) {
    return NextResponse.json(
      { error: "A valid support staff key is required." },
      { status: 401 },
    );
  }

  return NextResponse.json(
    { applications: await getPartnerApplicationQueue() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
