import "server-only";

import { randomUUID } from "node:crypto";
import { getDatabase } from "./db";
import type { ICalendarEvent } from "./icalendar";

export type StayCalendarFeed = {
  id: string;
  staySlug: string;
  name: string;
  lastSyncedAt?: string;
  lastSyncStatus: "never" | "success" | "error";
  lastSyncError?: string;
};

export type StayCalendarFeedWithUrl = StayCalendarFeed & {
  url: string;
};

type CalendarFeedRow = {
  id: string;
  stay_slug: string;
  feed_name: string;
  feed_url?: string;
  last_synced_at: string | null;
  last_sync_status: StayCalendarFeed["lastSyncStatus"];
  last_sync_error: string | null;
};

function mapFeed(row: CalendarFeedRow): StayCalendarFeed {
  return {
    id: row.id,
    staySlug: row.stay_slug,
    name: row.feed_name,
    lastSyncedAt: row.last_synced_at ?? undefined,
    lastSyncStatus: row.last_sync_status,
    lastSyncError: row.last_sync_error ?? undefined,
  };
}

export async function getStayCalendarFeeds(staySlug: string) {
  const sql = getDatabase();
  const rows = (await sql`
    SELECT
      id, stay_slug, feed_name, last_synced_at::text AS last_synced_at,
      last_sync_status, last_sync_error
    FROM stay_calendar_feeds
    WHERE stay_slug = ${staySlug}
    ORDER BY created_at ASC
  `) as CalendarFeedRow[];
  return rows.map(mapFeed);
}

export async function createStayCalendarFeed(input: {
  staySlug: string;
  name: string;
  url: string;
}) {
  const sql = getDatabase();
  const rows = (await sql`
    INSERT INTO stay_calendar_feeds (id, stay_slug, feed_name, feed_url)
    VALUES (${randomUUID()}, ${input.staySlug}, ${input.name}, ${input.url})
    ON CONFLICT (stay_slug, feed_url) DO NOTHING
    RETURNING
      id, stay_slug, feed_name, last_synced_at::text AS last_synced_at,
      last_sync_status, last_sync_error
  `) as CalendarFeedRow[];
  return rows[0] ? mapFeed(rows[0]) : undefined;
}

export async function getStayCalendarFeed(id: string) {
  const sql = getDatabase();
  const rows = (await sql`
    SELECT
      id, stay_slug, feed_name, feed_url,
      last_synced_at::text AS last_synced_at,
      last_sync_status, last_sync_error
    FROM stay_calendar_feeds
    WHERE id = ${id}
    LIMIT 1
  `) as CalendarFeedRow[];
  if (!rows[0]?.feed_url) return undefined;
  return { ...mapFeed(rows[0]), url: rows[0].feed_url };
}

export async function deleteStayCalendarFeed(id: string) {
  const sql = getDatabase();
  const auditEventId = randomUUID();
  const rows = (await sql`
    WITH deleted AS (
      DELETE FROM stay_calendar_feeds
      WHERE id = ${id}
      RETURNING id, stay_slug
    ), audit_event AS (
      INSERT INTO audit_events (
        id, actor_type, action, entity_type, entity_id, metadata
      )
      SELECT
        ${auditEventId}, 'staff', 'stay.calendar.feed_deleted',
        'stay_calendar_feed', deleted.id::text,
        jsonb_build_object('staySlug', deleted.stay_slug)
      FROM deleted
      RETURNING id
    )
    SELECT deleted.id
    FROM deleted
    LEFT JOIN audit_event ON TRUE
  `) as { id: string }[];
  return rows.length > 0;
}

export async function markStayCalendarFeedSyncFailed(
  feedId: string,
  message: string,
) {
  const sql = getDatabase();
  await sql`
    UPDATE stay_calendar_feeds
    SET
      last_sync_status = 'error',
      last_sync_error = ${message},
      last_synced_at = NOW()
    WHERE id = ${feedId}
  `;
}

export async function replaceStayCalendarEvents(input: {
  feedId: string;
  events: ICalendarEvent[];
}) {
  const sql = getDatabase();
  const batchId = randomUUID();
  const auditEventId = randomUUID();
  const eventsWithIds = input.events.map((event) => ({
    ...event,
    id: randomUUID(),
  }));
  const rows = (await sql`
    WITH incoming AS (
      SELECT
        (value->>'id')::uuid AS id,
        value->>'uid' AS event_uid,
        (value->>'startDate')::date AS start_date,
        (value->>'endDate')::date AS end_date
      FROM jsonb_array_elements(${JSON.stringify(eventsWithIds)}::jsonb)
        AS source(value)
    ), inserted AS (
      INSERT INTO stay_calendar_events (
        id, feed_id, sync_batch_id, event_uid, start_date, end_date
      )
      SELECT
        incoming.id, ${input.feedId}, ${batchId},
        incoming.event_uid, incoming.start_date, incoming.end_date
      FROM incoming
      RETURNING id
    ), updated AS (
      UPDATE stay_calendar_feeds
      SET
        active_sync_batch_id = ${batchId},
        last_synced_at = NOW(),
        last_sync_status = 'success',
        last_sync_error = NULL
      WHERE id = ${input.feedId}
        AND (SELECT COUNT(*) FROM inserted) =
          (SELECT COUNT(*) FROM incoming)
      RETURNING id, stay_slug
    ), audit_event AS (
      INSERT INTO audit_events (
        id, actor_type, action, entity_type, entity_id, metadata
      )
      SELECT
        ${auditEventId}, 'staff', 'stay.calendar.feed_synced',
        'stay_calendar_feed', updated.id::text,
        jsonb_build_object(
          'staySlug', updated.stay_slug,
          'importedEvents', (SELECT COUNT(*) FROM inserted)
        )
      FROM updated
      RETURNING id
    )
    SELECT
      (SELECT COUNT(*)::int FROM inserted) AS imported_events,
      (SELECT COUNT(*)::int FROM updated) AS updated_feeds,
      (SELECT COUNT(*)::int FROM audit_event) AS audit_events
  `) as Array<{
    imported_events: number;
    updated_feeds: number;
    audit_events: number;
  }>;
  if (!rows[0] || rows[0].updated_feeds !== 1) {
    throw new Error("The calendar feed was removed before its sync completed.");
  }

  await sql`
    DELETE FROM stay_calendar_events
    WHERE feed_id = ${input.feedId}
      AND sync_batch_id <> (
        SELECT active_sync_batch_id
        FROM stay_calendar_feeds
        WHERE id = ${input.feedId}
      )
  `;
  return rows[0].imported_events;
}

export async function getStayCalendarExportToken(staySlug: string) {
  const sql = getDatabase();
  const rows = (await sql`
    SELECT token::text AS token
    FROM stay_calendar_exports
    WHERE stay_slug = ${staySlug}
    LIMIT 1
  `) as { token: string }[];
  if (rows[0]) return rows[0].token;

  const token = randomUUID();
  const created = (await sql`
    INSERT INTO stay_calendar_exports (stay_slug, token)
    VALUES (${staySlug}, ${token})
    ON CONFLICT (stay_slug) DO NOTHING
    RETURNING token::text AS token
  `) as { token: string }[];
  if (created[0]) {
    await sql`
      INSERT INTO audit_events (
        id, actor_type, action, entity_type, entity_id, metadata
      ) VALUES (
        ${randomUUID()}, 'staff', 'stay.calendar.export_created',
        'stay_calendar_export', ${staySlug},
        '{}'::jsonb
      )
    `;
    return created[0].token;
  }

  const raced = (await sql`
    SELECT token::text AS token
    FROM stay_calendar_exports
    WHERE stay_slug = ${staySlug}
    LIMIT 1
  `) as { token: string }[];
  if (!raced[0]) {
    throw new Error("The stay calendar export could not be created.");
  }
  return raced[0].token;
}

export async function rotateStayCalendarExportToken(staySlug: string) {
  const sql = getDatabase();
  const token = randomUUID();
  const rows = (await sql`
    WITH updated AS (
      INSERT INTO stay_calendar_exports (stay_slug, token, rotated_at)
      VALUES (${staySlug}, ${token}, NOW())
      ON CONFLICT (stay_slug) DO UPDATE
      SET token = EXCLUDED.token, rotated_at = NOW()
      RETURNING token::text AS token
    ), audit_event AS (
      INSERT INTO audit_events (
        id, actor_type, action, entity_type, entity_id, metadata
      )
      SELECT
        ${randomUUID()}, 'staff', 'stay.calendar.export_rotated',
        'stay_calendar_export', ${staySlug}, '{}'::jsonb
      FROM updated
      RETURNING id
    )
    SELECT updated.token
    FROM updated
    LEFT JOIN audit_event ON TRUE
  `) as { token: string }[];
  if (!rows[0]) {
    throw new Error("The stay calendar export token could not be rotated.");
  }
  return rows[0].token;
}

export async function getStaySlugByCalendarExportToken(token: string) {
  const sql = getDatabase();
  const rows = (await sql`
    SELECT stay_slug
    FROM stay_calendar_exports
    WHERE token = ${token}::uuid
    LIMIT 1
  `) as { stay_slug: string }[];
  return rows[0]?.stay_slug;
}

export async function getConfirmedStayCalendarEvents(staySlug: string) {
  const sql = getDatabase();
  const rows = (await sql`
    SELECT id, check_in::text AS check_in, check_out::text AS check_out, rooms
    FROM bookings
    WHERE stay_slug = ${staySlug}
      AND status = 'confirmed'
      AND check_out > CURRENT_DATE
    ORDER BY check_in ASC
    LIMIT 5001
  `) as Array<{
    id: string;
    check_in: string;
    check_out: string;
    rooms: number;
  }>;
  if (rows.length > 5000) {
    throw new Error("The stay calendar contains too many reservations to export.");
  }
  return rows;
}
