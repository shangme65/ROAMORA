import "server-only";

import * as webpush from "web-push";
import { getDatabase } from "./db";
import {
  clearExpiredPushSubscription,
  getNotificationPreferences,
  Notification,
} from "./notificationStore";
import { isBrowserPushSubscription } from "./pushSubscription";

type DispatchResult = {
  status: Notification["status"];
  provider?: string;
  providerMessageId?: string;
  error?: string;
};

async function dispatchProvider(
  notification: Notification,
): Promise<DispatchResult> {
  if (notification.channel === "in_app") {
    return { status: "sent", provider: "in-app" };
  }

  if (notification.channel === "email") {
    const apiKey = process.env.RESEND_API_KEY?.trim();
    const from = process.env.RESEND_FROM_EMAIL?.trim();
    if (!apiKey || !from) {
      return {
        status: "provider-unconfigured",
        error: "RESEND_API_KEY or RESEND_FROM_EMAIL not configured",
      };
    }
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        from,
        to: [notification.recipient],
        subject: notification.subject ?? "Roamora notification",
        text: notification.body,
      }),
    });
    if (!response.ok) {
      const errorBody = await response.text().catch(() => "");
      return {
        status: "failed",
        error: `Resend returned ${response.status}${errorBody ? `: ${errorBody.slice(0, 300)}` : ""}`,
      };
    }
    const payload = (await response.json().catch(() => ({}))) as {
      id?: string;
    };
    return {
      status: "sent",
      provider: "resend",
      providerMessageId: payload.id,
    };
  }

  if (notification.channel === "sms") {
    const endpoint = process.env.SMS_WEBHOOK_URL?.trim();
    if (!endpoint) {
      return { status: "provider-unconfigured", error: "SMS_WEBHOOK_URL not configured" };
    }
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(process.env.SMS_WEBHOOK_TOKEN
          ? { Authorization: `Bearer ${process.env.SMS_WEBHOOK_TOKEN}` }
          : {}),
      },
      body: JSON.stringify({
        channel: notification.channel,
        recipient: notification.recipient,
        body: notification.body,
        eventType: notification.eventType,
      }),
    });
    if (!response.ok) {
      return { status: "failed", error: `SMS provider returned ${response.status}` };
    }
    const payload = (await response.json().catch(() => ({}))) as {
      id?: string;
    };
    return { status: "sent", provider: "sms-webhook", providerMessageId: payload.id };
  }

  if (!notification.accountId) {
    return { status: "failed", error: "Browser push requires an account" };
  }
  const preferences = await getNotificationPreferences(notification.accountId);
  if (!preferences.pushEnabled) {
    return {
      status: "provider-unconfigured",
      error: "Browser push notifications are disabled",
    };
  }

  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim();
  if (publicKey && privateKey && subject) {
    if (!preferences.pushSubscription) {
      return { status: "provider-unconfigured", error: "No browser push subscription" };
    }
    if (!isBrowserPushSubscription(preferences.pushSubscription)) {
      return {
        status: "failed",
        provider: "web-push",
        error: "Stored browser push subscription is invalid",
      };
    }
    const subscription = preferences.pushSubscription;
    webpush.setVapidDetails(subject, publicKey, privateKey);
    try {
      await webpush.sendNotification(
        subscription,
        JSON.stringify({
          title: notification.subject ?? "Roamora",
          body: notification.body,
          eventType: notification.eventType,
          url: "/account",
        }),
      );
      return { status: "sent", provider: "web-push" };
    } catch (error) {
      const statusCode =
        typeof error === "object" && error !== null && "statusCode" in error
          ? error.statusCode
          : undefined;
      if (statusCode === 404 || statusCode === 410) {
        await clearExpiredPushSubscription(
          notification.accountId,
          subscription.endpoint,
        );
        return {
          status: "failed",
          provider: "web-push",
          error: `Browser push subscription expired (HTTP ${statusCode}) and was removed.`,
        };
      }
      return {
        status: "failed",
        provider: "web-push",
        error: error instanceof Error ? error.message : "Browser push failed",
      };
    }
  }

  const endpoint = process.env.PUSH_WEBHOOK_URL?.trim();
  if (!endpoint) {
    return { status: "provider-unconfigured", error: "PUSH_WEBHOOK_URL not configured" };
  }
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(process.env.PUSH_WEBHOOK_TOKEN
        ? { Authorization: `Bearer ${process.env.PUSH_WEBHOOK_TOKEN}` }
        : {}),
    },
    body: JSON.stringify({
      channel: notification.channel,
      recipient: notification.recipient,
      body: notification.body,
      eventType: notification.eventType,
    }),
  });
  if (!response.ok) {
    return { status: "failed", error: `Push provider returned ${response.status}` };
  }
  const payload = (await response.json().catch(() => ({}))) as {
    id?: string;
  };
  return { status: "sent", provider: "push-webhook", providerMessageId: payload.id };
}

export async function dispatchNotification(notification: Notification) {
  const sql = getDatabase();
  let result: DispatchResult;
  try {
    result = await dispatchProvider(notification);
  } catch (error) {
    result = {
      status: "failed",
      error:
        error instanceof Error ? error.message : "Notification provider failed",
    };
  }
  await sql`
    UPDATE notifications
    SET
      status = ${result.status},
      provider = ${result.provider ?? null},
      provider_message_id = ${result.providerMessageId ?? null},
      error = ${result.error ?? null},
      attempts = attempts + 1,
      sent_at = ${result.status === "sent" ? new Date().toISOString() : null}
    WHERE id = ${notification.id}
  `;
  return result;
}
