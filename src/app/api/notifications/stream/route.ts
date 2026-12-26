import { cookies } from "next/headers";
import { getSessionAccount } from "../../../../lib/accountStore";
import { getNotifications } from "../../../../lib/notificationStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const cookieStore = await cookies();
  const account = await getSessionAccount(
    cookieStore.get("roamora_session")?.value,
  );

  if (!account) {
    return new Response("Unauthorized", { status: 401 });
  }

  const encoder = new TextEncoder();
  let timer: ReturnType<typeof setInterval> | undefined;
  let disposed = false;
  let seenIds = new Set<string>();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(
          encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
        );
      };

      const initial = await getNotifications(account.id);
      seenIds = new Set(initial.map((notification) => notification.id));
      send("snapshot", initial);

      timer = setInterval(async () => {
        if (disposed) return;
        try {
          const notifications = await getNotifications(account.id);
          const unseen = notifications
            .filter((notification) => !seenIds.has(notification.id))
            .reverse();
          unseen.forEach((notification) => send("notification", notification));
          seenIds = new Set(notifications.map((notification) => notification.id));
          controller.enqueue(encoder.encode(": heartbeat\n\n"));
        } catch {
          send("error", { message: "Notification stream temporarily unavailable" });
        }
      }, 2000);
    },
    cancel() {
      disposed = true;
      if (timer) clearInterval(timer);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
