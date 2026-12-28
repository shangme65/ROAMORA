import { NextResponse } from "next/server";
import {
  getPartnerApplicationForStaff,
  reviewPartnerApplication,
} from "../../../../../lib/partnerApplicationStore";
import { isPartnerApplicationDecision } from "../../../../../lib/partnerValidation";
import { hasSupportStaffAccess } from "../../../../../lib/supportAuth";
import { isRecord, isUuid } from "../../../../../lib/supportValidation";
import { getStayBySlug } from "../../../../../data/stays";

type RouteContext = { params: Promise<{ id: string }> };

export const runtime = "nodejs";

export async function PATCH(request: Request, context: RouteContext) {
  if (!hasSupportStaffAccess(request)) {
    return NextResponse.json(
      { error: "A valid support staff key is required." },
      { status: 401 },
    );
  }

  const { id } = await context.params;
  if (!isUuid(id)) {
    return NextResponse.json(
      { error: "Property application not found." },
      { status: 404 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "The review decision contains invalid JSON." },
      { status: 400 },
    );
  }

  const input = isRecord(body) ? body : undefined;
  const reviewerNotes =
    typeof input?.reviewerNotes === "string"
      ? input.reviewerNotes.trim()
      : "";
  const staySlug =
    typeof input?.staySlug === "string" ? input.staySlug.trim() : "";
  if (
    input?.status === "approved" &&
    (!staySlug || !getStayBySlug(staySlug))
  ) {
    return NextResponse.json(
      { error: "Choose a catalog stay to map this approved property." },
      { status: 400 },
    );
  }
  if (
    !isPartnerApplicationDecision(input?.status) ||
    (input?.reviewerNotes !== undefined &&
      typeof input.reviewerNotes !== "string") ||
    reviewerNotes.length > 1000 ||
    (input.status === "rejected" && reviewerNotes.length < 10)
  ) {
    return NextResponse.json(
      {
        error:
          "Choose an approval decision and provide a review note of at most 1000 characters. Rejections require at least 10 characters.",
      },
      { status: 400 },
    );
  }

  const current = await getPartnerApplicationForStaff(id);
  if (!current) {
    return NextResponse.json(
      { error: "Property application not found." },
      { status: 404 },
    );
  }
  if (current.status !== "pending") {
    return NextResponse.json(
      { error: "This property application has already been reviewed." },
      { status: 409 },
    );
  }

  const updated = await reviewPartnerApplication({
    id,
    status: input.status,
    reviewerNotes: reviewerNotes || undefined,
    staySlug: input.status === "approved" ? staySlug : undefined,
  });
  if (!updated) {
    return NextResponse.json(
      { error: "Another staff member has already reviewed this application." },
      { status: 409 },
    );
  }

  const application = await getPartnerApplicationForStaff(id);
  if (!application) {
    return NextResponse.json(
      { error: "The reviewed property application could not be loaded." },
      { status: 500 },
    );
  }
  return NextResponse.json(
    { application },
    { headers: { "Cache-Control": "no-store" } },
  );
}
