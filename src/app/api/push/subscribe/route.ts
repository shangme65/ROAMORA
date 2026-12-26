import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getSessionAccount } from "../../../../lib/accountStore";
import { updatePushSubscription } from "../../../../lib/notificationStore";
import { isBrowserPushSubscription } from "../../../../lib/pushSubscription";

export async function POST(request: Request) {
  const cookieStore = await cookies();
  const account = await getSessionAccount(
    cookieStore.get("roamora_session")?.value,
  );
  if (!account) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  let subscription: unknown;
  try {
    subscription = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid push subscription" },
      { status: 400 },
    );
  }

  if (!isBrowserPushSubscription(subscription)) {
    return NextResponse.json(
      { error: "Invalid push subscription" },
      { status: 400 },
    );
  }

  await updatePushSubscription({
    accountId: account.id,
    pushEnabled: true,
    pushSubscription: subscription,
  });

  return NextResponse.json({ subscribed: true });
}

export async function DELETE() {
  const cookieStore = await cookies();
  const account = await getSessionAccount(
    cookieStore.get("roamora_session")?.value,
  );
  if (!account) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  await updatePushSubscription({
    accountId: account.id,
    pushEnabled: false,
  });
  return NextResponse.json({ subscribed: false });
}
