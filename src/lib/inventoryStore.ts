import "server-only";

import { randomUUID } from "node:crypto";
import { getDatabase } from "./db";

export type AvailabilityResult = {
  available: boolean;
  availableRooms: number;
  minimumAvailableRooms: number;
};

export type AvailabilityWindow = {
  offset: number;
  checkIn: string;
  checkOut: string;
};

export type StayWindowAvailability = AvailabilityWindow & {
  staySlug: string;
  availableRooms: number;
  averageNightlyRate: number;
  nightlyRates: number[];
};

export type ManagedStayInventoryDay = {
  inventoryDate: string;
  roomCount: number;
  nightlyRate: number;
  hasCustomRate: boolean;
  heldRooms: number;
  bookedRooms: number;
  calendarBlockedRooms: number;
};

function isValidDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

export function validateStayDates(checkIn: string, checkOut: string) {
  if (!isValidDate(checkIn) || !isValidDate(checkOut)) return false;
  return new Date(`${checkOut}T00:00:00Z`) >
    new Date(`${checkIn}T00:00:00Z`);
}

export function validateStayInventoryRange(fromDate: string, throughDate: string) {
  if (!isValidDate(fromDate) || !isValidDate(throughDate)) return false;
  const from = new Date(`${fromDate}T00:00:00Z`);
  const through = new Date(`${throughDate}T00:00:00Z`);
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const days = (through.getTime() - from.getTime()) / 86_400_000 + 1;
  return from >= today && days >= 1 && days <= 90;
}

export async function getStayWindowAvailability(
  stays: Array<{ staySlug: string; defaultRate: number }>,
  windows: AvailabilityWindow[],
): Promise<StayWindowAvailability[]> {
  if (
    stays.length === 0 ||
    windows.length === 0 ||
    stays.some(
      (stay) =>
        !stay.staySlug ||
        !Number.isFinite(stay.defaultRate) ||
        stay.defaultRate <= 0,
    ) ||
    windows.some(
      (window) =>
        !Number.isInteger(window.offset) ||
        !validateStayDates(window.checkIn, window.checkOut),
    )
  ) {
    throw new Error("Stay availability search inputs are invalid.");
  }

  const sql = getDatabase();
  const rows = (await sql`
    WITH requested_stays AS (
      SELECT
        value->>'staySlug' AS stay_slug,
        (value->>'defaultRate')::numeric AS default_rate
      FROM jsonb_array_elements(${JSON.stringify(stays)}::jsonb)
        AS requested(value)
    ),
    requested_windows AS (
      SELECT
        (value->>'offset')::int AS date_offset,
        (value->>'checkIn')::date AS check_in,
        (value->>'checkOut')::date AS check_out
      FROM jsonb_array_elements(${JSON.stringify(windows)}::jsonb)
        AS requested(value)
    ),
    requested_nights AS (
      SELECT
        requested_stays.stay_slug,
        requested_stays.default_rate,
        requested_windows.date_offset,
        requested_windows.check_in,
        requested_windows.check_out,
        nights.inventory_date::date AS inventory_date
      FROM requested_stays
      CROSS JOIN requested_windows
      CROSS JOIN LATERAL generate_series(
        requested_windows.check_in,
        (requested_windows.check_out - INTERVAL '1 day')::date,
        INTERVAL '1 day'
      ) AS nights(inventory_date)
    ),
    availability_by_night AS (
      SELECT
        requested_nights.stay_slug,
        requested_nights.date_offset,
        requested_nights.check_in,
        requested_nights.check_out,
        COALESCE(inventory.available_rooms, 0)
          - COALESCE(holds.rooms, 0)
          - COALESCE(bookings.rooms, 0)
          - COALESCE(calendar.rooms, 0) AS available_rooms,
        COALESCE(inventory.base_price, requested_nights.default_rate)::float8
          AS nightly_rate
      FROM requested_nights
      LEFT JOIN stay_inventory inventory
        ON inventory.stay_slug = requested_nights.stay_slug
       AND inventory.inventory_date = requested_nights.inventory_date
      LEFT JOIN LATERAL (
        SELECT SUM(holds.rooms)::int AS rooms
        FROM availability_holds holds
        WHERE holds.stay_slug = requested_nights.stay_slug
          AND holds.status = 'active'
          AND holds.expires_at > NOW()
          AND holds.check_in <= requested_nights.inventory_date
          AND holds.check_out > requested_nights.inventory_date
      ) holds ON TRUE
      LEFT JOIN LATERAL (
        SELECT SUM(bookings.rooms)::int AS rooms
        FROM bookings
        WHERE bookings.stay_slug = requested_nights.stay_slug
          AND bookings.status = 'confirmed'
          AND bookings.check_in <= requested_nights.inventory_date
          AND bookings.check_out > requested_nights.inventory_date
      ) bookings ON TRUE
      LEFT JOIN LATERAL (
        SELECT COUNT(DISTINCT events.event_uid)::int AS rooms
        FROM stay_calendar_events events
        INNER JOIN stay_calendar_feeds feeds
          ON feeds.id = events.feed_id
         AND feeds.active_sync_batch_id = events.sync_batch_id
        WHERE feeds.stay_slug = requested_nights.stay_slug
          AND events.start_date <= requested_nights.inventory_date
          AND events.end_date > requested_nights.inventory_date
      ) calendar ON TRUE
    )
    SELECT
      stay_slug AS "staySlug",
      date_offset AS "offset",
      check_in::text AS "checkIn",
      check_out::text AS "checkOut",
      COALESCE(MIN(available_rooms), 0)::int AS "availableRooms",
      ROUND(AVG(nightly_rate)::numeric, 2)::float8 AS "averageNightlyRate",
      json_agg(nightly_rate ORDER BY inventory_date) AS "nightlyRates"
    FROM availability_by_night
    GROUP BY stay_slug, date_offset, check_in, check_out
  `) as StayWindowAvailability[];

  return rows;
}

export async function getStayNightlyRates(
  staySlug: string,
  checkIn: string,
  checkOut: string,
  defaultRate: number,
) {
  if (
    !staySlug ||
    !validateStayDates(checkIn, checkOut) ||
    !Number.isFinite(defaultRate) ||
    defaultRate <= 0
  ) {
    throw new Error("Stay rate lookup inputs are invalid.");
  }

  const sql = getDatabase();
  const rows = (await sql`
    SELECT
      COALESCE(inventory.base_price, ${defaultRate})::float8 AS nightly_rate
    FROM generate_series(
      ${checkIn}::date,
      (${checkOut}::date - INTERVAL '1 day')::date,
      INTERVAL '1 day'
    ) AS dates(inventory_date)
    LEFT JOIN stay_inventory inventory
      ON inventory.stay_slug = ${staySlug}
     AND inventory.inventory_date = dates.inventory_date::date
    ORDER BY dates.inventory_date
  `) as { nightly_rate: number }[];
  return rows.map((row) => row.nightly_rate);
}

export async function getManagedStayInventoryRange(input: {
  staySlug: string;
  fromDate: string;
  throughDate: string;
  defaultRate: number;
}): Promise<ManagedStayInventoryDay[]> {
  if (
    !input.staySlug ||
    !validateStayInventoryRange(input.fromDate, input.throughDate) ||
    !Number.isFinite(input.defaultRate) ||
    input.defaultRate <= 0
  ) {
    throw new Error("Stay inventory lookup inputs are invalid.");
  }

  const sql = getDatabase();
  const rows = (await sql`
    WITH dates AS (
      SELECT generate_series(
        ${input.fromDate}::date,
        ${input.throughDate}::date,
        INTERVAL '1 day'
      )::date AS inventory_date
    )
    SELECT
      dates.inventory_date::text AS inventory_date,
      COALESCE(inventory.available_rooms, 0)::int AS room_count,
      COALESCE(inventory.base_price, ${input.defaultRate})::float8
        AS nightly_rate,
      inventory.base_price IS NOT NULL AS has_custom_rate,
      COALESCE(holds.rooms, 0)::int AS held_rooms,
      COALESCE(bookings.rooms, 0)::int AS booked_rooms,
      COALESCE(calendar.rooms, 0)::int AS calendar_rooms
    FROM dates
    LEFT JOIN stay_inventory inventory
      ON inventory.stay_slug = ${input.staySlug}
     AND inventory.inventory_date = dates.inventory_date
    LEFT JOIN LATERAL (
      SELECT SUM(holds.rooms)::int AS rooms
      FROM availability_holds holds
      WHERE holds.stay_slug = ${input.staySlug}
        AND holds.status = 'active'
        AND holds.expires_at > NOW()
        AND holds.check_in <= dates.inventory_date
        AND holds.check_out > dates.inventory_date
    ) holds ON TRUE
    LEFT JOIN LATERAL (
      SELECT SUM(bookings.rooms)::int AS rooms
      FROM bookings
      WHERE bookings.stay_slug = ${input.staySlug}
        AND bookings.status = 'confirmed'
        AND bookings.check_in <= dates.inventory_date
        AND bookings.check_out > dates.inventory_date
    ) bookings ON TRUE
    LEFT JOIN LATERAL (
      SELECT COUNT(DISTINCT events.event_uid)::int AS rooms
      FROM stay_calendar_events events
      INNER JOIN stay_calendar_feeds feeds
        ON feeds.id = events.feed_id
       AND feeds.active_sync_batch_id = events.sync_batch_id
      WHERE feeds.stay_slug = ${input.staySlug}
        AND events.start_date <= dates.inventory_date
        AND events.end_date > dates.inventory_date
    ) calendar ON TRUE
    ORDER BY dates.inventory_date
  `) as Array<{
    inventory_date: string;
    room_count: number;
    nightly_rate: number;
    has_custom_rate: boolean;
    held_rooms: number;
    booked_rooms: number;
    calendar_rooms: number;
  }>;
  return rows.map((row) => ({
    inventoryDate: row.inventory_date,
    roomCount: row.room_count,
    nightlyRate: row.nightly_rate,
    hasCustomRate: row.has_custom_rate,
    heldRooms: row.held_rooms,
    bookedRooms: row.booked_rooms,
    calendarBlockedRooms: row.calendar_rooms,
  }));
}

export async function setManagedStayInventoryRange(input: {
  staySlug: string;
  fromDate: string;
  throughDate: string;
  roomCount: number;
  nightlyRate: number;
  actorType?: "staff" | "account";
  actorId?: string;
}) {
  if (
    !input.staySlug ||
    !validateStayInventoryRange(input.fromDate, input.throughDate) ||
    !Number.isInteger(input.roomCount) ||
    input.roomCount < 0 ||
    input.roomCount > 1000 ||
    !Number.isFinite(input.nightlyRate) ||
    input.nightlyRate < 0.01 ||
    input.nightlyRate > 100_000
  ) {
    throw new Error("Stay inventory update inputs are invalid.");
  }

  const sql = getDatabase();
  const auditEventId = randomUUID();
  const rows = (await sql`
    WITH dates AS (
      SELECT generate_series(
        ${input.fromDate}::date,
        ${input.throughDate}::date,
        INTERVAL '1 day'
      )::date AS inventory_date
    ), occupancy AS (
      SELECT
        dates.inventory_date,
        COALESCE(holds.rooms, 0)
          + COALESCE(bookings.rooms, 0)
          + COALESCE(calendar.rooms, 0) AS occupied_rooms
      FROM dates
      LEFT JOIN LATERAL (
        SELECT SUM(holds.rooms)::int AS rooms
        FROM availability_holds holds
        WHERE holds.stay_slug = ${input.staySlug}
          AND holds.status = 'active'
          AND holds.expires_at > NOW()
          AND holds.check_in <= dates.inventory_date
          AND holds.check_out > dates.inventory_date
      ) holds ON TRUE
      LEFT JOIN LATERAL (
        SELECT SUM(bookings.rooms)::int AS rooms
        FROM bookings
        WHERE bookings.stay_slug = ${input.staySlug}
          AND bookings.status = 'confirmed'
          AND bookings.check_in <= dates.inventory_date
          AND bookings.check_out > dates.inventory_date
      ) bookings ON TRUE
      LEFT JOIN LATERAL (
        SELECT COUNT(DISTINCT events.event_uid)::int AS rooms
        FROM stay_calendar_events events
        INNER JOIN stay_calendar_feeds feeds
          ON feeds.id = events.feed_id
         AND feeds.active_sync_batch_id = events.sync_batch_id
        WHERE feeds.stay_slug = ${input.staySlug}
          AND events.start_date <= dates.inventory_date
          AND events.end_date > dates.inventory_date
      ) calendar ON TRUE
    ), updated AS (
      INSERT INTO stay_inventory (
        stay_slug, inventory_date, available_rooms, base_price
      )
      SELECT
        ${input.staySlug}, dates.inventory_date,
        ${input.roomCount}, ${input.nightlyRate}
      FROM dates
      WHERE NOT EXISTS (
        SELECT 1
        FROM occupancy
        WHERE ${input.roomCount} < occupied_rooms
      )
      ON CONFLICT (stay_slug, inventory_date) DO UPDATE
      SET
        available_rooms = EXCLUDED.available_rooms,
        base_price = EXCLUDED.base_price
      RETURNING inventory_date
    ), write_summary AS (
      SELECT COUNT(*)::int AS updated_days FROM updated
    ), audit_event AS (
      INSERT INTO audit_events (
        id, actor_type, actor_id, action, entity_type, entity_id, metadata
      )
      SELECT
        ${auditEventId},
        ${input.actorType ?? "staff"},
        ${input.actorId ?? null},
        'stay.inventory.range_updated',
        'stay_inventory', ${input.staySlug},
        jsonb_build_object(
          'fromDate', ${input.fromDate},
          'throughDate', ${input.throughDate},
          'roomCount', ${input.roomCount},
          'nightlyRate', ${input.nightlyRate}
        )
      FROM write_summary
      WHERE updated_days > 0
      RETURNING id
    )
    SELECT
      write_summary.updated_days,
      (
        SELECT COUNT(*)::int
        FROM occupancy
        WHERE ${input.roomCount} < occupied_rooms
      ) AS blocked_days,
      (SELECT COUNT(*)::int FROM audit_event) AS audit_events
    FROM write_summary
  `) as Array<{
    updated_days: number;
    blocked_days: number;
    audit_events: number;
  }>;
  if (!rows[0]) {
    throw new Error("The stay inventory update could not be completed.");
  }
  return {
    updatedDays: rows[0].updated_days,
    blockedDays: rows[0].blocked_days,
  };
}

export async function getAvailability(
  staySlug: string,
  checkIn: string,
  checkOut: string,
  rooms = 1,
  excludedHoldId?: string,
): Promise<AvailabilityResult> {
  if (
    !validateStayDates(checkIn, checkOut) ||
    !Number.isInteger(rooms) ||
    rooms < 1
  ) {
    return { available: false, availableRooms: 0, minimumAvailableRooms: 0 };
  }

  const sql = getDatabase();
  const rows = (await sql`
    WITH dates AS (
      SELECT generate_series(
        ${checkIn}::date,
        (${checkOut}::date - INTERVAL '1 day')::date,
        INTERVAL '1 day'
      )::date AS inventory_date
    ),
    used AS (
      SELECT
        dates.inventory_date,
        COALESCE((
          SELECT SUM(holds.rooms)
          FROM availability_holds holds
          WHERE holds.stay_slug = ${staySlug}
            AND holds.status = 'active'
            AND holds.expires_at > NOW()
            AND holds.check_in <= dates.inventory_date
            AND holds.check_out > dates.inventory_date
            AND (${excludedHoldId ?? ""} = '' OR holds.id::text <> ${excludedHoldId ?? ""})
        ), 0)::int AS hold_rooms,
        COALESCE((
          SELECT SUM(bookings.rooms)
          FROM bookings
          WHERE bookings.stay_slug = ${staySlug}
            AND bookings.status = 'confirmed'
            AND bookings.check_in <= dates.inventory_date
            AND bookings.check_out > dates.inventory_date
        ), 0)::int AS booking_rooms
        , COALESCE((
          SELECT COUNT(DISTINCT events.event_uid)
          FROM stay_calendar_events events
          INNER JOIN stay_calendar_feeds feeds
            ON feeds.id = events.feed_id
           AND feeds.active_sync_batch_id = events.sync_batch_id
          WHERE feeds.stay_slug = ${staySlug}
            AND events.start_date <= dates.inventory_date
            AND events.end_date > dates.inventory_date
        ), 0)::int AS calendar_rooms
      FROM dates
    )
    SELECT
      COALESCE(
        MIN(
          GREATEST(
            COALESCE(inventory.available_rooms, 0)
              - used.hold_rooms
              - used.booking_rooms
              - used.calendar_rooms,
            0
          )
        ),
        0
      )::int
        AS minimum_available_rooms
    FROM used
    LEFT JOIN stay_inventory inventory
      ON inventory.stay_slug = ${staySlug}
     AND inventory.inventory_date = used.inventory_date
  `) as { minimum_available_rooms: number }[];

  const minimumAvailableRooms = rows[0]?.minimum_available_rooms ?? 0;
  return {
    available: minimumAvailableRooms >= rooms,
    availableRooms: minimumAvailableRooms,
    minimumAvailableRooms,
  };
}

export async function createAvailabilityHold(input: {
  staySlug: string;
  checkIn: string;
  checkOut: string;
  rooms: number;
}) {
  const availability = await getAvailability(
    input.staySlug,
    input.checkIn,
    input.checkOut,
    input.rooms,
  );
  if (!availability.available) return undefined;

  const sql = getDatabase();
  const holdId = randomUUID();
  const durationMinutes = Math.max(
    1,
    Number(process.env.AVAILABILITY_HOLD_MINUTES ?? "10"),
  );
  const expiresAt = new Date(
    Date.now() + durationMinutes * 60 * 1000,
  ).toISOString();
  const rows = (await sql`
    INSERT INTO availability_holds (
      id, stay_slug, check_in, check_out, rooms, expires_at, status
    ) VALUES (
      ${holdId}, ${input.staySlug}, ${input.checkIn}, ${input.checkOut},
      ${input.rooms}, ${expiresAt}, 'active'
    )
    RETURNING
      id, stay_slug, check_in::text AS check_in,
      check_out::text AS check_out, rooms,
      expires_at::text AS expires_at, status
  `) as Array<{
    id: string;
    stay_slug: string;
    check_in: string;
    check_out: string;
    rooms: number;
    expires_at: string;
    status: string;
  }>;
  return rows[0];
}

export async function getActiveAvailabilityHold(id: string) {
  const sql = getDatabase();
  const rows = (await sql`
    SELECT
      id, stay_slug, check_in::text AS check_in,
      check_out::text AS check_out, rooms,
      expires_at::text AS expires_at
    FROM availability_holds
    WHERE id = ${id}
      AND status = 'active'
      AND expires_at > NOW()
    LIMIT 1
  `) as Array<{
    id: string;
    stay_slug: string;
    check_in: string;
    check_out: string;
    rooms: number;
    expires_at: string;
  }>;
  return rows[0];
}

export async function releaseAvailabilityHold(id: string) {
  const sql = getDatabase();
  await sql`
    UPDATE availability_holds
    SET status = 'released'
    WHERE id = ${id} AND status = 'active'
  `;
}
