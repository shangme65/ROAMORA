import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getSessionAccount } from "../../../../../../lib/accountStore";
import {
  addSupportReplyByAccount,
  getSupportTicketForAccount,
} from "../../../../../../lib/supportStore";
import { isRecord, isUuid } from "../../../../../../lib/supportValidation";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext) {
  const cookieStore = await cookies();
  const account = await getSessionAccount(
    cookieStore.get("roamora_session")?.value,
  );
  if (!account) {
    return NextResponse.json(
      { error: "Sign in to reply to this support request." },
      { status: 401 },
    );
  }

  const { id } = await context.params;
  if (!isUuid(id)) {
    return NextResponse.json(
      { error: "Support request not found." },
      { status: 404 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "The reply contains invalid JSON." },
      { status: 400 },
    );
  }

  const message =
    isRecord(body) && typeof body.message === "string"
      ? body.message.trim()
      : "";
  if (message.length < 1 || message.length > 4000) {
    return NextResponse.json(
      { error: "Replies must contain between 1 and 4000 characters." },
      { status: 400 },
    );
  }

  const ticket = await getSupportTicketForAccount(id, account.id);
  if (!ticket) {
    return NextResponse.json(
      { error: "Support request not found." },
      { status: 404 },
    );
  }
  if (ticket.status === "resolved" || ticket.status === "closed") {
    return NextResponse.json(
      { error: "This support request is closed and cannot receive replies." },
      { status: 409 },
    );
  }

  const added = await addSupportReplyByAccount({
    ticketId: id,
    accountId: account.id,
    accountName: `${account.firstName} ${account.lastName}`,
    message,
  });
  if (!added) {
    return NextResponse.json(
      { error: "This support request is closed and cannot receive replies." },
      { status: 409 },
    );
  }

  const updatedTicket = await getSupportTicketForAccount(id, account.id);
  return NextResponse.json({ ticket: updatedTicket });
}
