import { NextResponse } from "next/server";
import { hasSupportStaffAccess } from "../../../../../lib/supportAuth";
import {
  getSupportTicketForStaff,
  updateSupportTicketByStaff,
} from "../../../../../lib/supportStore";
import {
  isRecord,
  isSupportStatus,
  isUuid,
} from "../../../../../lib/supportValidation";

type RouteContext = { params: Promise<{ id: string }> };

export const runtime = "nodejs";

export async function GET(request: Request, context: RouteContext) {
  if (!hasSupportStaffAccess(request)) {
    return NextResponse.json(
      { error: "A valid support staff key is required." },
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
  const ticket = await getSupportTicketForStaff(id);
  if (!ticket) {
    return NextResponse.json(
      { error: "Support request not found." },
      { status: 404 },
    );
  }
  return NextResponse.json(
    { ticket },
    { headers: { "Cache-Control": "no-store" } },
  );
}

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
      { error: "Support request not found." },
      { status: 404 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "The support update contains invalid JSON." },
      { status: 400 },
    );
  }

  const input = isRecord(body) ? body : undefined;
  const status =
    input?.status === undefined ? undefined : input.status;
  const message =
    input?.message === undefined
      ? undefined
      : typeof input.message === "string"
        ? input.message.trim()
        : null;
  if (
    (status !== undefined && !isSupportStatus(status)) ||
    message === null ||
    (message !== undefined && message.length > 4000) ||
    (status === undefined && !message)
  ) {
    return NextResponse.json(
      { error: "Provide a valid status, a reply, or both." },
      { status: 400 },
    );
  }

  const currentTicket = await getSupportTicketForStaff(id);
  if (!currentTicket) {
    return NextResponse.json(
      { error: "Support request not found." },
      { status: 404 },
    );
  }

  const updated = await updateSupportTicketByStaff({
    ticketId: id,
    status: isSupportStatus(status) ? status : currentTicket.status,
    message: message || undefined,
  });
  if (!updated) {
    return NextResponse.json(
      { error: "The support request could not be updated." },
      { status: 500 },
    );
  }

  const ticket = await getSupportTicketForStaff(id);
  return NextResponse.json({ ticket });
}
