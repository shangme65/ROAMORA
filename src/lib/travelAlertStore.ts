import "server-only";

import { randomUUID } from "node:crypto";
import { getDatabase } from "./db";
import type { Notification, NotificationChannel } from "./notificationStore";
import type { TravelAlert } from "../types/alerts";

type TravelAlertRow = {
  id: string;
  account_id: string;
  account_email?: string;
  stay_slug: string;
  check_in: string;
  check_out: string;
  rooms: number;
  watch_price: boolean;
  watch_availability: boolean;
  baseline_price: string | number;
  last_seen_price: string | number;
  last_available: boolean;
  enabled: boolean;
  created_at: string;
  last_checked_at: string | null;
  lock_token?: string;
};

type NotificationRow = {
  id: string;
  account_id: string;
  booking_id: string | null;
  channel: NotificationChannel;
  event_type: string;
  recipient: string;
  subject: string | null;
  body: string;
  status: Notification["status"];
  provider: string | null;
  provider_message_id: string | null;
  error: string | null;
  attempts: number;
  created_at: string;
  sent_at: string | null;
};

export type ClaimedTravelAlert = TravelAlert & {
  accountId: string;
  accountEmail: string;
  lockToken: string;
};

export type AlertNotificationInput = {
  channel: NotificationChannel;
  recipient: string;
  eventType: string;
  subject: string;
  body: string;
};

function mapTravelAlert(row: TravelAlertRow): TravelAlert {
  return {
    id: row.id,
    staySlug: row.stay_slug,
    checkIn: row.check_in,
    checkOut: row.check_out,
    rooms: row.rooms,
    watchPrice: row.watch_price,
    watchAvailability: row.watch_availability,
    baselinePrice: Number(row.baseline_price),
    lastSeenPrice: Number(row.last_seen_price),
    lastAvailable: row.last_available,
    enabled: row.enabled,
    createdAt: row.created_at,
    lastCheckedAt: row.last_checked_at ?? undefined,
  };
}

function mapClaimedTravelAlert(row: TravelAlertRow): ClaimedTravelAlert {
  if (!row.lock_token || !row.account_email) {
    throw new Error(`Claimed alert ${row.id} is missing claim details.`);
  }
  return {
    ...mapTravelAlert(row),
    accountId: row.account_id,
    accountEmail: row.account_email,
    lockToken: row.lock_token,
  };
}

function mapNotification(row: NotificationRow): Notification {
  return {
    id: row.id,
    accountId: row.account_id,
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

export async function getTravelAlerts(accountId: string) {
  const sql = getDatabase();
  const rows = (await sql`
    SELECT
      id, account_id, stay_slug, check_in::text AS check_in,
      check_out::text AS check_out, rooms, watch_price, watch_availability,
      baseline_price, last_seen_price, last_available, enabled,
      created_at::text AS created_at,
      last_checked_at::text AS last_checked_at
    FROM travel_alerts
    WHERE account_id = ${accountId}
    ORDER BY enabled DESC, created_at DESC
  `) as TravelAlertRow[];
  return rows.map(mapTravelAlert);
}

export async function createTravelAlert(input: {
  accountId: string;
  staySlug: string;
  checkIn: string;
  checkOut: string;
  rooms: number;
  watchPrice: boolean;
  watchAvailability: boolean;
  currentPrice: number;
  currentlyAvailable: boolean;
}) {
  const sql = getDatabase();
  const alertId = randomUUID();
  const rows = (await sql`
    INSERT INTO travel_alerts (
      id, account_id, stay_slug, check_in, check_out, rooms,
      watch_price, watch_availability, baseline_price, last_seen_price,
      last_available, next_check_at
    ) VALUES (
      ${alertId}, ${input.accountId}, ${input.staySlug},
      ${input.checkIn}, ${input.checkOut}, ${input.rooms},
      ${input.watchPrice}, ${input.watchAvailability}, ${input.currentPrice},
      ${input.currentPrice}, ${input.currentlyAvailable}, NOW()
    )
    ON CONFLICT (account_id, stay_slug, check_in, check_out, rooms)
    DO UPDATE SET
      watch_price = EXCLUDED.watch_price,
      watch_availability = EXCLUDED.watch_availability,
      baseline_price = EXCLUDED.baseline_price,
      last_seen_price = EXCLUDED.last_seen_price,
      last_available = EXCLUDED.last_available,
      enabled = TRUE,
      next_check_at = NOW(),
      last_checked_at = NULL,
      locked_until = NULL,
      lock_token = NULL,
      updated_at = NOW()
    RETURNING
      id, account_id, stay_slug, check_in::text AS check_in,
      check_out::text AS check_out, rooms, watch_price, watch_availability,
      baseline_price, last_seen_price, last_available, enabled,
      created_at::text AS created_at,
      last_checked_at::text AS last_checked_at
  `) as TravelAlertRow[];
  return rows[0] ? mapTravelAlert(rows[0]) : undefined;
}

export async function deleteTravelAlert(accountId: string, alertId: string) {
  const sql = getDatabase();
  const rows = (await sql`
    DELETE FROM travel_alerts
    WHERE account_id = ${accountId} AND id = ${alertId}
    RETURNING id
  `) as { id: string }[];
  return rows.length > 0;
}

export async function claimDueTravelAlerts(limit = 25) {
  const sql = getDatabase();
  const lockToken = randomUUID();
  const rows = (await sql`
    WITH due_alerts AS (
      SELECT id
      FROM travel_alerts
      WHERE enabled = TRUE
        AND next_check_at <= NOW()
        AND (locked_until IS NULL OR locked_until < NOW())
      ORDER BY next_check_at ASC, created_at ASC
      LIMIT ${Math.max(1, Math.min(Math.floor(limit), 100))}
      FOR UPDATE SKIP LOCKED
    ), claimed_alerts AS (
      UPDATE travel_alerts AS alert
      SET
        locked_until = NOW() + INTERVAL '30 minutes',
        lock_token = ${lockToken},
        updated_at = NOW()
      FROM due_alerts
      WHERE alert.id = due_alerts.id
      RETURNING
        alert.id, alert.account_id, alert.stay_slug,
        alert.check_in::text AS check_in,
        alert.check_out::text AS check_out,
        alert.rooms, alert.watch_price, alert.watch_availability,
        alert.baseline_price, alert.last_seen_price,
        alert.last_available, alert.enabled,
        alert.created_at::text AS created_at,
        alert.last_checked_at::text AS last_checked_at,
        alert.lock_token
    )
    SELECT claimed_alerts.*, accounts.email AS account_email
    FROM claimed_alerts
    JOIN accounts ON accounts.id = claimed_alerts.account_id
  `) as TravelAlertRow[];
  return rows.map(mapClaimedTravelAlert);
}

export async function releaseTravelAlertClaim(
  alertId: string,
  lockToken: string,
) {
  const sql = getDatabase();
  await sql`
    UPDATE travel_alerts
    SET
      locked_until = NULL,
      lock_token = NULL,
      next_check_at = NOW() + INTERVAL '15 minutes',
      updated_at = NOW()
    WHERE id = ${alertId} AND lock_token = ${lockToken}
  `;
}

export async function completeTravelAlertCheck(input: {
  alertId: string;
  lockToken: string;
  currentPrice: number;
  currentlyAvailable: boolean;
  enabled: boolean;
  priceDropped: boolean;
  availabilityRestored: boolean;
  notifications: AlertNotificationInput[];
}) {
  const sql = getDatabase();
  const notificationPayload = JSON.stringify(
    input.notifications.map((notification) => ({
      id: randomUUID(),
      ...notification,
    })),
  );
  const auditEventId = randomUUID();
  const rows = (await sql`
    WITH finalized_alert AS (
      UPDATE travel_alerts
      SET
        last_seen_price = ${input.currentPrice},
        last_available = ${input.currentlyAvailable},
        last_checked_at = NOW(),
        enabled = ${input.enabled},
        next_check_at = CASE
          WHEN ${input.enabled}
            THEN NOW() + INTERVAL '1 hour'
          ELSE NOW()
        END,
        locked_until = NULL,
        lock_token = NULL,
        updated_at = NOW()
      WHERE id = ${input.alertId}
        AND lock_token = ${input.lockToken}
      RETURNING id, account_id
    ), queued_notifications AS (
      INSERT INTO notifications (
        id, account_id, channel, event_type, recipient,
        subject, body, status
      )
      SELECT
        notification.id::uuid, finalized_alert.account_id,
        notification.channel, notification.event_type,
        notification.recipient, notification.subject,
        notification.body, 'queued'
      FROM finalized_alert
      CROSS JOIN LATERAL jsonb_to_recordset(
        ${notificationPayload}::jsonb
      ) AS notification(
        id TEXT, channel TEXT, event_type TEXT,
        recipient TEXT, subject TEXT, body TEXT
      )
      RETURNING
        id, account_id, booking_id, channel, event_type, recipient,
        subject, body, status, provider, provider_message_id, error,
        attempts, created_at::text AS created_at, sent_at::text AS sent_at
    ), audit_event AS (
      INSERT INTO audit_events (
        id, actor_type, actor_id, action, entity_type, entity_id, metadata
      )
      SELECT
        ${auditEventId}, 'account', account_id,
        'travel.alert.triggered', 'travel_alert', id::text,
        jsonb_build_object(
          'priceDropped', ${input.priceDropped},
          'availabilityRestored', ${input.availabilityRestored}
        )
      FROM finalized_alert
      WHERE ${input.notifications.length > 0}
      RETURNING id
    )
    SELECT
      queued_notifications.id, queued_notifications.account_id,
      queued_notifications.booking_id, queued_notifications.channel,
      queued_notifications.event_type, queued_notifications.recipient,
      queued_notifications.subject, queued_notifications.body,
      queued_notifications.status, queued_notifications.provider,
      queued_notifications.provider_message_id, queued_notifications.error,
      queued_notifications.attempts, queued_notifications.created_at,
      queued_notifications.sent_at
    FROM queued_notifications
  `) as NotificationRow[];
  return rows.map(mapNotification);
}
