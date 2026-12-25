import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getSessionAccount } from "../../../lib/accountStore";
import { getBooking } from "../../../lib/bookingStore";
import {
  createReview,
  getApprovedReviews,
  getPendingReviews,
  hasReviewForBooking,
} from "../../../lib/reviewStore";
import { getStayBySlug } from "../../../data/stays";
import { Review } from "../../../types/reviews";

export const runtime = "nodejs";

function isScore(value: unknown) {
  return typeof value === "number" && value >= 1 && value <= 5;
}

function isReviewInput(value: unknown): value is {
  staySlug: string;
  bookingId: string;
  rating: number;
  categories: {
    cleanliness: number;
    location: number;
    comfort: number;
    communication: number;
    value: number;
  };
  text: string;
} {
  if (!value || typeof value !== "object") return false;
  const input = value as Record<string, unknown>;
  const categories = input.categories as Record<string, unknown> | undefined;
  return (
    typeof input.staySlug === "string" &&
    typeof input.bookingId === "string" &&
    isScore(input.rating) &&
    !!categories &&
    isScore(categories.cleanliness) &&
    isScore(categories.location) &&
    isScore(categories.comfort) &&
    isScore(categories.communication) &&
    isScore(categories.value) &&
    typeof input.text === "string" &&
    input.text.trim().length >= 20 &&
    input.text.trim().length <= 1000
  );
}

function moderationKeyMatches(request: Request) {
  const secret = process.env.MODERATION_SECRET;
  return (
    !!secret &&
    request.headers.get("x-moderation-key") === secret
  );
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const status = url.searchParams.get("status");

  if (status === "pending") {
    if (!moderationKeyMatches(request)) {
      return NextResponse.json(
        { error: "A valid moderation key is required." },
        { status: 401 },
      );
    }
    return NextResponse.json({ reviews: await getPendingReviews() });
  }

  const staySlug = url.searchParams.get("staySlug");
  if (!staySlug || !getStayBySlug(staySlug)) {
    return NextResponse.json(
      { error: "A valid stay is required." },
      { status: 400 },
    );
  }

  return NextResponse.json({ reviews: await getApprovedReviews(staySlug) });
}

export async function POST(request: Request) {
  const cookieStore = await cookies();
  const account = await getSessionAccount(
    cookieStore.get("roamora_session")?.value,
  );
  if (!account) {
    return NextResponse.json(
      { error: "Sign in to submit a verified review." },
      { status: 401 },
    );
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json(
      { error: "The review request contains invalid JSON." },
      { status: 400 },
    );
  }

  if (!isReviewInput(input)) {
    return NextResponse.json(
      { error: "Review scores and text are invalid." },
      { status: 400 },
    );
  }

  const stay = getStayBySlug(input.staySlug);
  const booking = await getBooking(input.bookingId);
  if (!stay || !booking) {
    return NextResponse.json(
      { error: "The stay or booking reference could not be found." },
      { status: 404 },
    );
  }

  if (
    booking.status !== "confirmed" ||
    booking.staySlug !== input.staySlug ||
    booking.email.toLowerCase() !== account.email.toLowerCase()
  ) {
    return NextResponse.json(
      { error: "This booking is not eligible for a review." },
      { status: 403 },
    );
  }

  if (
    new Date(`${booking.checkOut}T23:59:59Z`).getTime() >
    Date.now()
  ) {
    return NextResponse.json(
      { error: "Reviews can be submitted after the stay has ended." },
      { status: 409 },
    );
  }

  if (await hasReviewForBooking(input.bookingId)) {
    return NextResponse.json(
      { error: "A review has already been submitted for this booking." },
      { status: 409 },
    );
  }

  const review: Review = {
    id: randomUUID(),
    staySlug: input.staySlug,
    bookingId: input.bookingId,
    accountId: account.id,
    authorName: `${account.firstName} ${account.lastName.charAt(0)}.`,
    rating: input.rating,
    categories: input.categories,
    text: input.text.trim(),
    status: "pending",
    createdAt: new Date().toISOString(),
    reports: [],
  };

  await createReview(review);
  return NextResponse.json(
    { review },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
