import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getSessionAccount } from "../../../../../lib/accountStore";
import { getSupportTicketForAccount } from "../../../../../lib/supportStore";
import { isUuid } from "../../../../../lib/supportValidation";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: RouteContext) {
  const cookieStore = await cookies();
  const account = await getSessionAccount(
    cookieStore.get("roamora_session")?.value,
  );
  if (!account) {
    return NextResponse.json(
      { error: "Sign in to view this support request." },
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

  const ticket = await getSupportTicketForAccount(id, account.id);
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
