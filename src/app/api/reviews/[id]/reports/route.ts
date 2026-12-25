import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getSessionAccount } from "../../../../../lib/accountStore";
import { getReview, reportReview } from "../../../../../lib/reviewStore";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ id: string }>;
};

const validReasons = [
  "spam",
  "offensive",
  "false-information",
  "personal-information",
  "other",
] as const;

export async function POST(request: Request, context: RouteContext) {
  const cookieStore = await cookies();
  const account = await getSessionAccount(
    cookieStore.get("roamora_session")?.value,
  );
  if (!account) {
    return NextResponse.json(
      { error: "Sign in to report a review." },
      { status: 401 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "The report request contains invalid JSON." },
      { status: 400 },
    );
  }

  const input =
    body && typeof body === "object"
      ? (body as Record<string, unknown>)
      : undefined;
  const reason = input?.reason;
  const details = input?.details;
  if (
    typeof reason !== "string" ||
    !validReasons.includes(reason as (typeof validReasons)[number]) ||
    typeof details !== "string" ||
    details.trim().length > 500
  ) {
    return NextResponse.json(
      { error: "A valid abuse reason and details are required." },
      { status: 400 },
    );
  }

  const { id } = await context.params;
  const existing = await getReview(id);
  if (!existing || existing.status !== "approved") {
    return NextResponse.json(
      { error: "Only published reviews can be reported." },
      { status: 404 },
    );
  }

  const review = await reportReview(id, {
    accountId: account.id,
    reason,
    details: details.trim(),
  });

  return NextResponse.json({
    success: true,
    reportCount: review?.reports.length ?? 0,
  });
}
