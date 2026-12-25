import { NextResponse } from "next/server";
import { getStayBySlug } from "../../../../data/stays";
import { cancelBooking, getBooking } from "../../../../lib/bookingStore";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(_request: Request, context: RouteContext) {
  const { id } = await context.params;
  const booking = await getBooking(id);

  if (!booking) {
    return NextResponse.json(
      { error: "Booking not found." },
      { status: 404 },
    );
  }

  return NextResponse.json(
    { booking },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function PATCH(request: Request, context: RouteContext) {
  const { id } = await context.params;
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "The cancellation request contains invalid JSON." },
      { status: 400 },
    );
  }

  if (
    !body ||
    typeof body !== "object" ||
    (body as Record<string, unknown>).status !== "cancelled"
  ) {
    return NextResponse.json(
      { error: "Only cancellation status changes are supported." },
      { status: 400 },
    );
  }

  const existing = await getBooking(id);
  if (!existing) {
    return NextResponse.json(
      { error: "Booking not found." },
      { status: 404 },
    );
  }

  const stay = getStayBySlug(existing.staySlug);
  if (!stay) {
    return NextResponse.json(
      { error: "The booked stay no longer exists." },
      { status: 409 },
    );
  }

  const refundAmount = stay.freeCancellation
    ? existing.total
    : Math.round(existing.total * 0.5 * 100) / 100;
  const booking = await cancelBooking(id, refundAmount);

  return NextResponse.json(
    { booking },
    { headers: { "Cache-Control": "no-store" } },
  );
}
