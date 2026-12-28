import { NextResponse } from "next/server";
import { getSupportHoursSnapshot } from "../../../../lib/supportHours";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json(getSupportHoursSnapshot(), {
    headers: { "Cache-Control": "no-store" },
  });
}
