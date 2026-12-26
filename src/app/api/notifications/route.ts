import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getSessionAccount } from "../../../lib/accountStore";
import {
  getNotificationPreferences,
  getNotifications,
  updateNotificationPreferences,
} from "../../../lib/notificationStore";

export const runtime = "nodejs";

async function getAccount() {
  const cookieStore = await cookies();
  return getSessionAccount(cookieStore.get("roamora_session")?.value);
}

export async function GET() {
  const account = await getAccount();
  if (!account) {
    return NextResponse.json(
      { error: "Sign in to view notifications." },
      { status: 401 },
    );
  }

  const [preferences, notifications] = await Promise.all([
    getNotificationPreferences(account.id),
    getNotifications(account.id),
  ]);
  return NextResponse.json(
    { preferences, notifications },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function PUT(request: Request) {
  const account = await getAccount();
  if (!account) {
    return NextResponse.json(
      { error: "Sign in to update notification preferences." },
      { status: 401 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "The preference request contains invalid JSON." },
      { status: 400 },
    );
  }

  const input =
    body && typeof body === "object"
      ? (body as Record<string, unknown>)
      : undefined;
  if (
    typeof input?.emailEnabled !== "boolean" ||
    typeof input.smsEnabled !== "boolean" ||
    typeof input.pushEnabled !== "boolean" ||
    (input.phone !== undefined && typeof input.phone !== "string") ||
    (input.pushSubscription !== undefined &&
      (typeof input.pushSubscription !== "object" ||
        input.pushSubscription === null))
  ) {
    return NextResponse.json(
      { error: "Notification preferences are invalid." },
      { status: 400 },
    );
  }

  const preferences = await updateNotificationPreferences({
    accountId: account.id,
    emailEnabled: input.emailEnabled,
    smsEnabled: input.smsEnabled,
    pushEnabled: input.pushEnabled,
    phone:
      typeof input.phone === "string" ? input.phone : undefined,
    pushSubscription:
      typeof input.pushSubscription === "object"
        ? input.pushSubscription
        : undefined,
  });

  return NextResponse.json({ preferences });
}
