import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getSessionAccount } from "../../../../lib/accountStore";
import { getBooking } from "../../../../lib/bookingStore";
import {
  createSupportTicket,
  getSupportTicketsForAccount,
} from "../../../../lib/supportStore";
import {
  isRecord,
  isSupportCategory,
  isUuid,
} from "../../../../lib/supportValidation";

export const runtime = "nodejs";

async function getAccount() {
  const cookieStore = await cookies();
  return getSessionAccount(cookieStore.get("roamora_session")?.value);
}

export async function GET() {
  const account = await getAccount();
  if (!account) {
    return NextResponse.json(
      { error: "Sign in to view support requests." },
      { status: 401 },
    );
  }

  return NextResponse.json(
    { tickets: await getSupportTicketsForAccount(account.id) },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  const account = await getAccount();
  if (!account) {
    return NextResponse.json(
      { error: "Sign in to contact support." },
      { status: 401 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "The support request contains invalid JSON." },
      { status: 400 },
    );
  }

  const input = isRecord(body) ? body : undefined;
  const subject = typeof input?.subject === "string" ? input.subject.trim() : "";
  const message =
    typeof input?.message === "string" ? input.message.trim() : "";
  const bookingId =
    typeof input?.bookingId === "string" && input.bookingId.trim()
      ? input.bookingId.trim()
      : undefined;
  const bookingIdIsValid =
    input?.bookingId === undefined ||
    input.bookingId === null ||
    typeof input.bookingId === "string";
  if (
    !isSupportCategory(input?.category) ||
    subject.length < 5 ||
    subject.length > 120 ||
    message.length < 1 ||
    message.length > 4000 ||
    !bookingIdIsValid ||
    (bookingId !== undefined && !isUuid(bookingId))
  ) {
    return NextResponse.json(
      { error: "The support category, subject, or message is invalid." },
      { status: 400 },
    );
  }

  if (bookingId) {
    const booking = await getBooking(bookingId);
    if (!booking) {
      return NextResponse.json(
        { error: "The selected booking could not be found." },
        { status: 404 },
      );
    }
    if (
      booking.accountId !== account.id &&
      booking.email.toLowerCase() !== account.email.toLowerCase()
    ) {
      return NextResponse.json(
        { error: "You can only attach your own booking to a support request." },
        { status: 403 },
      );
    }
  }

  const ticket = await createSupportTicket({
    accountId: account.id,
    accountName: `${account.firstName} ${account.lastName}`,
    bookingId,
    category: input.category,
    subject,
    message,
  });
  if (!ticket) {
    return NextResponse.json(
      { error: "The support request could not be created." },
      { status: 500 },
    );
  }

  return NextResponse.json({ ticket }, { status: 201 });
}
