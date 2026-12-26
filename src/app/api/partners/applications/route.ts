import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getSessionAccount } from "../../../../lib/accountStore";
import { createPartnerApplication } from "../../../../lib/partnerApplicationStore";
import { parsePartnerApplicationInput } from "../../../../lib/partnerValidation";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const cookieStore = await cookies();
  const account = await getSessionAccount(
    cookieStore.get("roamora_session")?.value,
  );
  if (!account) {
    return NextResponse.json(
      { error: "Sign in to submit a property application." },
      { status: 401 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "The property application contains invalid JSON." },
      { status: 400 },
    );
  }

  const application = parsePartnerApplicationInput(body);
  if (!application) {
    return NextResponse.json(
      { error: "Check the property details and authorization confirmation." },
      { status: 400 },
    );
  }

  const result = await createPartnerApplication({
    accountId: account.id,
    application,
  });
  if (!result.created) {
    return NextResponse.json(
      {
        error: "A pending application for this property already exists.",
        application: result.application,
      },
      { status: 409 },
    );
  }

  return NextResponse.json(
    { application: result.application },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
