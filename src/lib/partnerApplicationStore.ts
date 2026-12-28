import "server-only";

import { randomUUID } from "node:crypto";
import { getDatabase } from "./db";
import type {
  PartnerApplication,
  PartnerApplicationReviewItem,
  PartnerApplicationStatus,
  PartnerHostBooking,
  PartnerHostDashboard,
} from "../types/partners";
import type { PartnerApplicationInput } from "./partnerValidation";

type ApplicationRow = {
  id: string;
  property_name: string;
  property_type: PartnerApplication["propertyType"];
  location: string;
  country_code: string;
  room_count: number;
  stay_slug: string | null;
  website_url: string | null;
  description: string;
  contact_phone: string;
  status: PartnerApplicationStatus;
  created_at: string;
  reviewed_at: string | null;
  reviewer_notes: string | null;
  commission_rate_bps?: number | null;
  commission_basis?: "booking_total" | "room_subtotal" | null;
};

type ReviewApplicationRow = ApplicationRow & {
  applicant_first_name: string;
  applicant_last_name: string;
  applicant_email: string;
};

function mapApplication(row: ApplicationRow): PartnerApplication {
  return {
    id: row.id,
    propertyName: row.property_name,
    propertyType: row.property_type,
    location: row.location,
    countryCode: row.country_code,
    roomCount: row.room_count,
    staySlug: row.stay_slug ?? undefined,
    websiteUrl: row.website_url ?? undefined,
    description: row.description,
    contactPhone: row.contact_phone,
    status: row.status,
    createdAt: row.created_at,
    reviewedAt: row.reviewed_at ?? undefined,
    reviewerNotes: row.reviewer_notes ?? undefined,
    commissionRateBps: row.commission_rate_bps ?? undefined,
    commissionBasis: row.commission_basis ?? undefined,
  };
}

function mapReviewApplication(
  row: ReviewApplicationRow,
): PartnerApplicationReviewItem {
  return {
    ...mapApplication(row),
    applicantName: `${row.applicant_first_name} ${row.applicant_last_name}`,
    applicantEmail: row.applicant_email,
  };
}

export async function getPartnerApplicationsForAccount(accountId: string) {
  const sql = getDatabase();
  const rows = (await sql`
    SELECT
      id, property_name, property_type, location, country_code, room_count, stay_slug, website_url,
      description, contact_phone, status, created_at::text AS created_at,
      reviewed_at::text AS reviewed_at, reviewer_notes
    FROM property_applications
    WHERE account_id = ${accountId}
    ORDER BY created_at DESC
    LIMIT 20
  `) as ApplicationRow[];
  return rows.map(mapApplication);
}

export async function createPartnerApplication(input: {
  accountId: string;
  application: PartnerApplicationInput;
}) {
  const sql = getDatabase();
  const applicationId = randomUUID();
  const auditEventId = randomUUID();
  const rows = (await sql`
    WITH new_application AS (
      INSERT INTO property_applications (
        id, account_id, property_name, property_type, location, country_code, room_count,
        website_url, description, contact_phone, ownership_confirmed_at
      ) VALUES (
        ${applicationId}, ${input.accountId}, ${input.application.propertyName},
        ${input.application.propertyType}, ${input.application.location}, ${input.application.countryCode},
        ${input.application.roomCount}, ${input.application.websiteUrl ?? null},
        ${input.application.description}, ${input.application.contactPhone},
        NOW()
      )
      ON CONFLICT DO NOTHING
      RETURNING
        id, property_name, property_type, location, country_code, room_count, stay_slug, website_url,
        description, contact_phone, status, created_at, reviewed_at,
        reviewer_notes
    ), audit_event AS (
      INSERT INTO audit_events (
        id, actor_type, actor_id, action, entity_type, entity_id, metadata
      )
      SELECT
        ${auditEventId}, 'account', ${input.accountId},
        'partner.application.submitted', 'property_application', id::text,
        jsonb_build_object(
          'propertyType', property_type,
          'location', location,
          'countryCode', country_code
        )
      FROM new_application
      RETURNING id
    )
    SELECT
      new_application.id, new_application.property_name,
      new_application.property_type, new_application.location,
      new_application.country_code,
      new_application.room_count, new_application.stay_slug, new_application.website_url,
      new_application.description, new_application.contact_phone,
      new_application.status,
      new_application.created_at::text AS created_at,
      new_application.reviewed_at::text AS reviewed_at,
      new_application.reviewer_notes
    FROM new_application
    JOIN audit_event ON TRUE
  `) as ApplicationRow[];

  if (rows[0]) return { application: mapApplication(rows[0]), created: true };

  const existingRows = (await sql`
    SELECT
      id, property_name, property_type, location, country_code, room_count, stay_slug, website_url,
      description, contact_phone, status, created_at::text AS created_at,
      reviewed_at::text AS reviewed_at, reviewer_notes
    FROM property_applications
    WHERE account_id = ${input.accountId}
      AND lower(property_name) = lower(${input.application.propertyName})
      AND status = 'pending'
    LIMIT 1
  `) as ApplicationRow[];
  if (existingRows[0]) {
    return { application: mapApplication(existingRows[0]), created: false };
  }
  throw new Error("The property application could not be saved.");
}

export async function getPartnerApplicationQueue() {
  const sql = getDatabase();
  const rows = (await sql`
    SELECT
      application.id, application.property_name, application.property_type,
      application.location, application.country_code, application.room_count, application.stay_slug, application.website_url,
      application.description, application.contact_phone, application.status,
      application.created_at::text AS created_at,
      application.reviewed_at::text AS reviewed_at,
      application.reviewer_notes,
      account.first_name AS applicant_first_name,
      account.last_name AS applicant_last_name,
      account.email AS applicant_email
    FROM property_applications AS application
    JOIN accounts AS account ON account.id = application.account_id
    WHERE application.status = 'pending'
    ORDER BY application.created_at ASC
    LIMIT 100
  `) as ReviewApplicationRow[];
  return rows.map(mapReviewApplication);
}

export async function getPartnerApplicationForStaff(id: string) {
  const sql = getDatabase();
  const rows = (await sql`
    SELECT
      application.id, application.property_name, application.property_type,
      application.location, application.country_code, application.room_count, application.stay_slug, application.website_url,
      application.description, application.contact_phone, application.status,
      application.created_at::text AS created_at,
      application.reviewed_at::text AS reviewed_at,
      application.reviewer_notes,
      account.first_name AS applicant_first_name,
      account.last_name AS applicant_last_name,
      account.email AS applicant_email
    FROM property_applications AS application
    JOIN accounts AS account ON account.id = application.account_id
    WHERE application.id = ${id}
    LIMIT 1
  `) as ReviewApplicationRow[];
  return rows[0] ? mapReviewApplication(rows[0]) : undefined;
}

export async function reviewPartnerApplication(input: {
  id: string;
  status: Exclude<PartnerApplicationStatus, "pending">;
  reviewerNotes?: string;
  staySlug?: string;
}) {
  const sql = getDatabase();
  const auditEventId = randomUUID();
  const rows = (await sql`
    WITH reviewed_application AS (
      UPDATE property_applications
      SET
        status = ${input.status},
        stay_slug = ${input.status === "approved" ? input.staySlug ?? null : null},
        reviewer_notes = ${input.reviewerNotes ?? null},
        reviewed_at = NOW(),
        updated_at = NOW()
      WHERE id = ${input.id} AND status = 'pending'
      RETURNING id, status
    ), audit_event AS (
      INSERT INTO audit_events (
        id, actor_type, action, entity_type, entity_id, metadata
      )
      SELECT
        ${auditEventId}, 'staff',
        'partner.application.' || status,
        'property_application', id::text,
        jsonb_build_object('status', status)
      FROM reviewed_application
      RETURNING id
    )
    SELECT reviewed_application.id
    FROM reviewed_application
    JOIN audit_event ON TRUE
  `) as { id: string }[];
  return rows[0] !== undefined;
}

export async function getPartnerHostDashboard(
  accountId: string,
): Promise<PartnerHostDashboard> {
  const sql = getDatabase();
  const propertyRows = (await sql`
    SELECT
      id, property_name, property_type, location, country_code, room_count, stay_slug,
      website_url, description, contact_phone, status,
      created_at::text AS created_at,
      reviewed_at::text AS reviewed_at, reviewer_notes,
      commission_rate_bps, commission_basis
    FROM property_applications
    WHERE account_id = ${accountId} AND status = 'approved'
    ORDER BY created_at DESC
  `) as ApplicationRow[];

  const bookingRows = (await sql`
    SELECT
      booking.id, booking.stay_slug, booking.stay_name,
      booking.first_name, booking.last_name,
      booking.check_in::text AS check_in,
      booking.check_out::text AS check_out,
      booking.rooms, booking.guests, booking.total, booking.currency,
      booking.status, booking.payment_status,
      booking.created_at::text AS created_at
    FROM bookings AS booking
    INNER JOIN property_applications AS application
      ON application.stay_slug = booking.stay_slug
     AND application.account_id = ${accountId}
     AND application.status = 'approved'
    ORDER BY booking.created_at DESC
    LIMIT 100
  `) as Array<{
    id: string;
    stay_slug: string;
    stay_name: string;
    first_name: string;
    last_name: string;
    check_in: string;
    check_out: string;
    rooms: number;
    guests: number;
    total: string | number;
    currency: "USD" | "EUR" | "GBP";
    status: "confirmed" | "cancelled";
    payment_status: string;
    created_at: string;
  }>;

  const bookings: PartnerHostBooking[] = bookingRows.map((row) => ({
    id: row.id,
    staySlug: row.stay_slug,
    stayName: row.stay_name,
    guestName: `${row.first_name} ${row.last_name}`,
    checkIn: row.check_in,
    checkOut: row.check_out,
    rooms: row.rooms,
    guests: row.guests,
    total: Number(row.total),
    currency: row.currency,
    status: row.status,
    paymentStatus: row.payment_status,
    createdAt: row.created_at,
  }));

  const financeRows = (await sql`
    SELECT application.id AS property_id, booking.currency,
      COALESCE(SUM(
        GREATEST(
          (CASE application.commission_basis
            WHEN 'room_subtotal' THEN booking.subtotal - booking.discount
            ELSE booking.total
          END) - COALESCE(booking.refund_amount, 0), 0
        ) * application.commission_rate_bps / 10000.0
      ) FILTER (WHERE booking.payment_status = 'paid' AND booking.status <> 'cancelled'), 0) AS earned,
      COALESCE((SELECT SUM(payout.amount) FROM partner_payouts payout
        WHERE payout.application_id = application.id AND payout.currency = booking.currency), 0) AS paid
    FROM property_applications application
    LEFT JOIN bookings booking ON booking.stay_slug = application.stay_slug
    WHERE application.account_id = ${accountId} AND application.status = 'approved'
      AND application.commission_rate_bps IS NOT NULL
      AND application.commission_basis IS NOT NULL
    GROUP BY application.id, booking.currency
  `) as Array<{ property_id: string; currency: "USD" | "EUR" | "GBP" | null; earned: string | number; paid: string | number }>;
  const finance = financeRows.filter((row) => row.currency).map((row) => {
    const earned = Number(row.earned);
    const paid = Number(row.paid);
    return { propertyId: row.property_id, currency: row.currency!, earned, paid, balance: Math.max(0, earned - paid) };
  });
  const identityRows = (await sql`
    SELECT status, country_code FROM identity_verifications WHERE account_id = ${accountId} LIMIT 1
  `) as Array<{ status: string; country_code: string }>;

  return {
    properties: propertyRows.map(mapApplication),
    bookings,
    finance,
    identityVerification: identityRows[0] ? { status: identityRows[0].status, countryCode: identityRows[0].country_code } : undefined,
  };
}

export async function getApprovedPartnerPropertyForAccount(
  accountId: string,
  applicationId: string,
) {
  const sql = getDatabase();
  const rows = (await sql`
    SELECT
      id, property_name, property_type, location, country_code, room_count, stay_slug,
      website_url, description, contact_phone, status,
      created_at::text AS created_at,
      reviewed_at::text AS reviewed_at, reviewer_notes
    FROM property_applications
    WHERE id = ${applicationId}
      AND account_id = ${accountId}
      AND status = 'approved'
    LIMIT 1
  `) as ApplicationRow[];
  return rows[0] ? mapApplication(rows[0]) : undefined;
}

export async function setPartnerCommissionTerms(input: {
  applicationId: string;
  rateBps: number | null;
  basis: "booking_total" | "room_subtotal" | null;
}) {
  const sql = getDatabase();
  const rows = (await sql`
    UPDATE property_applications
    SET commission_rate_bps = ${input.rateBps}, commission_basis = ${input.basis}, updated_at = NOW()
    WHERE id = ${input.applicationId} AND status = 'approved'
    RETURNING id
  `) as { id: string }[];
  return rows.length > 0;
}

export async function getApprovedPartnerPropertiesForStaff() {
  const sql = getDatabase();
  return await sql`
    SELECT id, property_name, commission_rate_bps, commission_basis
    FROM property_applications WHERE status = 'approved'
    ORDER BY property_name
  ` as Array<{ id: string; property_name: string; commission_rate_bps: number | null; commission_basis: "booking_total" | "room_subtotal" | null }>;
}

export async function getPartnerQualitySnapshot() {
  const sql = getDatabase();
  return await sql`
    SELECT application.id, application.property_name, application.location, application.stay_slug,
      COALESCE(review_data.review_count, 0)::int AS review_count,
      review_data.average_rating,
      COALESCE(review_data.report_count, 0)::int AS report_count,
      COALESCE(booking_data.booking_count, 0)::int AS booking_count,
      COALESCE(booking_data.cancelled_count, 0)::int AS cancelled_count,
      CASE WHEN COALESCE(booking_data.booking_count, 0) = 0 THEN NULL
        ELSE ROUND(100.0 * booking_data.cancelled_count / booking_data.booking_count, 1) END AS cancellation_rate
    FROM property_applications application
    LEFT JOIN LATERAL (
      SELECT COUNT(*) AS review_count, ROUND(AVG(review.rating), 2) AS average_rating,
        (SELECT COUNT(*) FROM abuse_reports report JOIN reviews reported ON reported.id = report.review_id
          WHERE reported.stay_slug = application.stay_slug AND reported.status = 'approved') AS report_count
      FROM reviews review
      WHERE review.stay_slug = application.stay_slug AND review.status = 'approved'
    ) review_data ON TRUE
    LEFT JOIN LATERAL (
      SELECT COUNT(*) AS booking_count,
        COUNT(*) FILTER (WHERE booking.status = 'cancelled') AS cancelled_count
      FROM bookings booking WHERE booking.stay_slug = application.stay_slug
    ) booking_data ON TRUE
    WHERE application.status = 'approved'
    ORDER BY application.property_name
  ` as Array<{ id: string; property_name: string; location: string; stay_slug: string | null; review_count: number; average_rating: number | string | null; report_count: number; booking_count: number; cancelled_count: number; cancellation_rate: number | string | null }>;
}

export async function recordPartnerPayout(input: {
  applicationId: string;
  amount: number;
  currency: "USD" | "EUR" | "GBP";
  reference: string;
  staffId: string;
}) {
  const sql = getDatabase();
  const rows = (await sql`
    INSERT INTO partner_payouts (id, application_id, amount, currency, payout_reference, created_by)
    SELECT ${randomUUID()}, id, ${input.amount}, ${input.currency}, ${input.reference}, ${input.staffId}
    FROM property_applications WHERE id = ${input.applicationId} AND status = 'approved'
    RETURNING id
  `) as { id: string }[];
  return rows.length > 0;
}
