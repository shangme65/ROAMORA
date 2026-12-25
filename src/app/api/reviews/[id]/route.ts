import { NextResponse } from "next/server";
import { moderateReview } from "../../../../lib/reviewStore";
import { ReviewStatus } from "../../../../types/reviews";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ id: string }>;
};

function moderationKeyMatches(request: Request) {
  const secret = process.env.MODERATION_SECRET;
  return (
    !!secret &&
    request.headers.get("x-moderation-key") === secret
  );
}

export async function PATCH(request: Request, context: RouteContext) {
  if (!moderationKeyMatches(request)) {
    return NextResponse.json(
      { error: "A valid moderation key is required." },
      { status: 401 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "The moderation request contains invalid JSON." },
      { status: 400 },
    );
  }

  const status =
    body && typeof body === "object"
      ? (body as Record<string, unknown>).status
      : undefined;
  if (status !== "approved" && status !== "rejected") {
    return NextResponse.json(
      { error: "Moderation status must be approved or rejected." },
      { status: 400 },
    );
  }

  const { id } = await context.params;
  const review = await moderateReview(id, status as ReviewStatus);
  if (!review) {
    return NextResponse.json(
      { error: "Review not found." },
      { status: 404 },
    );
  }

  return NextResponse.json({ review });
}
