import "server-only";

import { randomUUID } from "node:crypto";
import { getDatabase } from "./db";

export type NotificationChannel = "email" | "sms" | "push" | "in_app";
export type NotificationStatus =
  | "queued"
  | "sent"
  | "failed"
  | "provider-unconfigured";

export type NotificationPreferences = {
  accountId: string;
  emailEnabled: boolean;
  smsEnabled: boolean;
  pushEnabled: boolean;
  phone?: string;
  pushSubscription?: unknown;
  updatedAt: string;
};

export type Notification = {
  id: string;
  accountId?: string;
  bookingId?: string;
  channel: NotificationChannel;
  eventType: string;
  recipient: string;
  subject?: string;
  body: string;
  status: NotificationStatus;
  provider?: string;
  providerMessageId?: string;
  error?: string;
  attempts: number;
  createdAt: string;
  sentAt?: string;
};

type PreferencesRow = {
  account_id: string;
  email_enabled: boolean;
  sms_enabled: boolean;
  push_enabled: boolean;
  phone: string | null;
  push_subscription: unknown;
  updated_at: string;
};

type NotificationRow = {
  id: string;
  account_id: string | null;
  booking_id: string | null;
  channel: NotificationChannel;
  event_type: string;
  recipient: string;
  subject: string | null;
  body: string;
  status: NotificationStatus;
  provider: string | null;
  provider_message_id: string | null;
  error: string | null;
  attempts: number;
  created_at: string;
  sent_at: string | null;
};

function mapPreferences(row: PreferencesRow): NotificationPreferences {
  return {
    accountId: row.account_id,
    emailEnabled: row.email_enabled,
    smsEnabled: row.sms_enabled,
    pushEnabled: row.push_enabled,
    phone: row.phone ?? undefined,
    pushSubscription: row.push_subscription ?? undefined,
    updatedAt: row.updated_at,
  };
}

function mapNotification(row: NotificationRow): Notification {
  return {
    id: row.id,
    accountId: row.account_id ?? undefined,
    bookingId: row.booking_id ?? undefined,
    channel: row.channel,
    eventType: row.event_type,
    recipient: row.recipient,
    subject: row.subject ?? undefined,
    body: row.body,
    status: row.status,
    provider: row.provider ?? undefined,
    providerMessageId: row.provider_message_id ?? undefined,
    error: row.error ?? undefined,
    attempts: row.attempts,
    createdAt: row.created_at,
    sentAt: row.sent_at ?? undefined,
  };
}

export async function getNotificationPreferences(accountId: string) {
  const sql = getDatabase();
  const rows = (await sql`
    SELECT
      account_id, email_enabled, sms_enabled, push_enabled, phone,
      push_subscription, updated_at::text AS updated_at
    FROM notification_preferences
    WHERE account_id = ${accountId}
    LIMIT 1
  `) as PreferencesRow[];

  if (rows[0]) return mapPreferences(rows[0]);

  const defaults = (await sql`
    INSERT INTO notification_preferences (account_id)
    VALUES (${accountId})
    ON CONFLICT (account_id) DO NOTHING
    RETURNING
      account_id, email_enabled, sms_enabled, push_enabled, phone,
      push_subscription, updated_at::text AS updated_at
  `) as PreferencesRow[];
  return defaults[0]
    ? mapPreferences(defaults[0])
    : {
        accountId,
        emailEnabled: true,
        smsEnabled: false,
        pushEnabled: false,
        updatedAt: new Date().toISOString(),
      };
}

export async function updateNotificationPreferences(input: {
  accountId: string;
  emailEnabled: boolean;
  smsEnabled: boolean;
  pushEnabled: boolean;
  phone?: string;
  pushSubscription?: unknown;
}) {
  const sql = getDatabase();
  const rows = (await sql`
    INSERT INTO notification_preferences (
      account_id, email_enabled, sms_enabled, push_enabled, phone,
      push_subscription, updated_at
    ) VALUES (
      ${input.accountId}, ${input.emailEnabled}, ${input.smsEnabled},
      ${input.pushEnabled}, ${input.phone ?? null},
      ${input.pushSubscription ? JSON.stringify(input.pushSubscription) : null}::jsonb,
      NOW()
    )
    ON CONFLICT (account_id) DO UPDATE SET
      email_enabled = EXCLUDED.email_enabled,
      sms_enabled = EXCLUDED.sms_enabled,
      push_enabled = EXCLUDED.push_enabled,
      phone = EXCLUDED.phone,
      push_subscription = EXCLUDED.push_subscription,
      updated_at = NOW()
    RETURNING
      account_id, email_enabled, sms_enabled, push_enabled, phone,
      push_subscription, updated_at::text AS updated_at
  `) as PreferencesRow[];
  return rows[0] ? mapPreferences(rows[0]) : undefined;
}

export async function updatePushSubscription(input: {
  accountId: string;
  pushEnabled: boolean;
  pushSubscription?: unknown;
}) {
  const sql = getDatabase();
  const serializedSubscription =
    input.pushEnabled && input.pushSubscription !== undefined
      ? JSON.stringify(input.pushSubscription)
      : null;
  const rows = (await sql`
    INSERT INTO notification_preferences (
      account_id, push_enabled, push_subscription, updated_at
    ) VALUES (
      ${input.accountId}, ${input.pushEnabled},
      ${serializedSubscription}::jsonb, NOW()
    )
    ON CONFLICT (account_id) DO UPDATE SET
      push_enabled = EXCLUDED.push_enabled,
      push_subscription = EXCLUDED.push_subscription,
      updated_at = NOW()
    RETURNING
      account_id, email_enabled, sms_enabled, push_enabled, phone,
      push_subscription, updated_at::text AS updated_at
  `) as PreferencesRow[];
  return rows[0] ? mapPreferences(rows[0]) : undefined;
}

export async function clearExpiredPushSubscription(
  accountId: string,
  endpoint: string,
) {
  const sql = getDatabase();
  await sql`
    UPDATE notification_preferences
    SET push_enabled = FALSE, push_subscription = NULL, updated_at = NOW()
    WHERE account_id = ${accountId}
      AND push_subscription->>'endpoint' = ${endpoint}
  `;
}

export async function queueNotification(input: {
  accountId?: string;
  bookingId?: string;
  channel: NotificationChannel;
  eventType: string;
  recipient: string;
  subject?: string;
  body: string;
}) {
  const sql = getDatabase();
  const id = randomUUID();
  const rows = (await sql`
    INSERT INTO notifications (
      id, account_id, booking_id, channel, event_type, recipient,
      subject, body, status
    ) VALUES (
      ${id}, ${input.accountId ?? null}, ${input.bookingId ?? null},
      ${input.channel}, ${input.eventType}, ${input.recipient},
      ${input.subject ?? null}, ${input.body}, 'queued'
    )
    RETURNING
      id, account_id, booking_id, channel, event_type, recipient,
      subject, body, status, provider, provider_message_id, error,
      attempts, created_at::text AS created_at, sent_at::text AS sent_at
  `) as NotificationRow[];
  return rows[0] ? mapNotification(rows[0]) : undefined;
}

export async function getNotifications(accountId: string) {
  const sql = getDatabase();
  const rows = (await sql`
    SELECT
      id, account_id, booking_id, channel, event_type, recipient,
      subject, body, status, provider, provider_message_id, error,
      attempts, created_at::text AS created_at, sent_at::text AS sent_at
    FROM notifications
    WHERE account_id = ${accountId}
    ORDER BY created_at DESC
    LIMIT 50
  `) as NotificationRow[];
  return rows.map(mapNotification);
}
