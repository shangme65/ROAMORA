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

export async function getStayWindowAvailability(
  staySlugs: string[],
  windows: AvailabilityWindow[],
): Promise<StayWindowAvailability[]> {
  if (
    staySlugs.length === 0 ||
    windows.length === 0 ||
    staySlugs.some((slug) => !slug) ||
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
      SELECT stay_slug
      FROM jsonb_array_elements_text(${JSON.stringify(staySlugs)}::jsonb)
        AS requested(stay_slug)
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
          - COALESCE(bookings.rooms, 0) AS available_rooms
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
    )
    SELECT
      stay_slug AS "staySlug",
      date_offset AS "offset",
      check_in::text AS "checkIn",
      check_out::text AS "checkOut",
      COALESCE(MIN(available_rooms), 0)::int AS "availableRooms"
    FROM availability_by_night
    GROUP BY stay_slug, date_offset, check_in, check_out
  `) as StayWindowAvailability[];

  return rows;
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
      FROM dates
    )
    SELECT
      COALESCE(
        MIN(
          GREATEST(
            COALESCE(inventory.available_rooms, 0)
              - used.hold_rooms
              - used.booking_rooms,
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
