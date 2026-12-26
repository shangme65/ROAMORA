import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getRecentAuditEvents } from "../../../lib/auditStore";
import { getInternalReconciliationReport } from "../../../lib/reconciliationStore";

export const runtime = "nodejs";

function hasAuditAccess(request: Request) {
  const expected = process.env.MODERATION_SECRET?.trim();
  const supplied = request.headers.get("x-moderation-key")?.trim();
  if (!expected || !supplied) return false;

  const expectedBuffer = Buffer.from(expected);
  const suppliedBuffer = Buffer.from(supplied);
  return (
    expectedBuffer.length === suppliedBuffer.length &&
    timingSafeEqual(expectedBuffer, suppliedBuffer)
  );
}

export async function GET(request: Request) {
  if (!hasAuditAccess(request)) {
    return NextResponse.json(
      { error: "A valid moderation key is required." },
      { status: 401 },
    );
  }

  const [events, reconciliation] = await Promise.all([
    getRecentAuditEvents(),
    getInternalReconciliationReport(),
  ]);
  return NextResponse.json(
    { events, reconciliation },
    { headers: { "Cache-Control": "no-store" } },
  );
}
