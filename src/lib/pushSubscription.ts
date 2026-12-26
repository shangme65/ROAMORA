import type { PushSubscription } from "web-push";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isBrowserPushSubscription(
  value: unknown,
): value is PushSubscription {
  if (!isRecord(value) || !isRecord(value.keys)) return false;

  const endpoint = value.endpoint;
  const p256dh = value.keys.p256dh;
  const auth = value.keys.auth;
  const expirationTime = value.expirationTime;
  if (
    typeof endpoint !== "string" ||
    endpoint.length > 4096 ||
    typeof p256dh !== "string" ||
    p256dh.length > 1024 ||
    typeof auth !== "string" ||
    auth.length > 1024 ||
    !/^[A-Za-z0-9_-]+$/.test(p256dh) ||
    !/^[A-Za-z0-9_-]+$/.test(auth) ||
    (expirationTime !== undefined &&
      expirationTime !== null &&
      (typeof expirationTime !== "number" ||
        !Number.isFinite(expirationTime) ||
        expirationTime < 0))
  ) {
    return false;
  }

  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }

  const hostname = url.hostname.toLowerCase();
  const trustedPushHost =
    hostname === "fcm.googleapis.com" ||
    hostname === "updates.push.services.mozilla.com" ||
    hostname === "web.push.apple.com" ||
    hostname.endsWith(".notify.windows.com");

  return (
    url.protocol === "https:" &&
    !url.username &&
    !url.password &&
    !url.hash &&
    trustedPushHost
  );
}
