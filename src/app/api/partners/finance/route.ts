import { NextResponse } from "next/server";
import { getApprovedPartnerPropertiesForStaff, recordPartnerPayout, setPartnerCommissionTerms } from "../../../../lib/partnerApplicationStore";
import { hasSupportStaffAccess } from "../../../../lib/supportAuth";
import { isRecord, isUuid } from "../../../../lib/supportValidation";

export const runtime = "nodejs";

export async function GET(request: Request) {
  if (!hasSupportStaffAccess(request)) return NextResponse.json({ error: "A valid support staff key is required." }, { status: 401 });
  return NextResponse.json({ properties: await getApprovedPartnerPropertiesForStaff() }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  if (!hasSupportStaffAccess(request)) {
    return NextResponse.json({ error: "A valid support staff key is required." }, { status: 401 });
  }
  let body: unknown;
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Enter valid finance details." }, { status: 400 });
  }
  if (!isRecord(body) || typeof body.applicationId !== "string" || !isUuid(body.applicationId)) {
    return NextResponse.json({ error: "Choose an approved property." }, { status: 400 });
  }
  if (body.action === "commission") {
    const rateBps = body.rateBps;
    const basis = body.basis;
    if ((rateBps !== null && (typeof rateBps !== "number" || !Number.isInteger(rateBps) || rateBps < 0 || rateBps > 10000)) ||
      (basis !== null && basis !== "booking_total" && basis !== "room_subtotal") ||
      ((rateBps === null) !== (basis === null))) {
      return NextResponse.json({ error: "Set a rate from 0% to 100% and a supported basis, or clear both terms." }, { status: 400 });
    }
    const updated = await setPartnerCommissionTerms({ applicationId: body.applicationId, rateBps, basis });
    return updated ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Approved property not found." }, { status: 404 });
  }
  if (body.action === "payout") {
    if (typeof body.amount !== "number" || !Number.isFinite(body.amount) || body.amount <= 0 || body.amount > 1_000_000 ||
      !["USD", "EUR", "GBP"].includes(String(body.currency)) || typeof body.reference !== "string" ||
      !body.reference.trim() || body.reference.trim().length > 120) {
      return NextResponse.json({ error: "Enter a positive payout amount, supported currency, and transfer reference." }, { status: 400 });
    }
    const recorded = await recordPartnerPayout({ applicationId: body.applicationId, amount: Math.round(body.amount * 100) / 100,
      currency: body.currency as "USD" | "EUR" | "GBP", reference: body.reference.trim(), staffId: "support-staff" });
    return recorded ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Approved property not found." }, { status: 404 });
  }
  return NextResponse.json({ error: "Choose a supported finance action." }, { status: 400 });
}
