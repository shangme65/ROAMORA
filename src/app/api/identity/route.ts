import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getSessionAccount } from "../../../lib/accountStore";
import {
  getIdentityVerification,
  requestIdentityVerification,
} from "../../../lib/identityStore";

export const runtime = "nodejs";

async function getAccount() {
  const cookieStore = await cookies();
  return getSessionAccount(cookieStore.get("roamora_session")?.value);
}

export async function GET() {
  const account = await getAccount();
  if (!account) {
    return NextResponse.json(
      { error: "Sign in to view identity verification." },
      { status: 401 },
    );
  }

  const verification = await getIdentityVerification(account.id);
  return NextResponse.json({ verification });
}

export async function POST(request: Request) {
  const account = await getAccount();
  if (!account) {
    return NextResponse.json(
      { error: "Sign in to request identity verification." },
      { status: 401 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "The request contains invalid JSON." },
      { status: 400 },
    );
  }

  const input =
    body && typeof body === "object"
      ? (body as Record<string, unknown>)
      : undefined;
  const documentType = input?.documentType;
  const countryCode = input?.countryCode;
  const documentLastFour = input?.documentLastFour;

  if (
    typeof documentType !== "string" ||
    !["passport", "national-id", "drivers-license"].includes(documentType) ||
    typeof countryCode !== "string" ||
    !/^[A-Z]{2}$/.test(countryCode) ||
    typeof documentLastFour !== "string" ||
    !/^\d{4}$/.test(documentLastFour)
  ) {
    return NextResponse.json(
      {
        error:
          "Document type, two-letter country code, and four-digit document suffix are required.",
      },
      { status: 400 },
    );
  }

  const verification = await requestIdentityVerification({
    accountId: account.id,
    documentType,
    countryCode,
    documentLastFour,
  });

  return NextResponse.json(
    { verification },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
