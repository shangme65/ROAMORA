import "server-only";

import { randomUUID } from "node:crypto";
import { getDatabase, hasDatabaseConnection } from "./db";
import {
  AbuseReport,
  Review,
  ReviewCategoryScores,
  ReviewStatus,
} from "../types/reviews";

type DbReviewRow = {
  id: string;
  stay_slug: string;
  booking_id: string;
  account_id: string;
  author_name: string;
  rating: string | number;
  categories: ReviewCategoryScores;
  text: string;
  status: ReviewStatus;
  created_at: string;
  moderated_at: string | null;
};

type DbReportRow = {
  id: string;
  account_id: string;
  reason: string;
  details: string;
  created_at: string;
};

function mapReview(row: DbReviewRow, reports: AbuseReport[]): Review {
  return {
    id: row.id,
    staySlug: row.stay_slug,
    bookingId: row.booking_id,
    accountId: row.account_id,
    authorName: row.author_name,
    rating: Number(row.rating),
    categories: row.categories,
    text: row.text,
    status: row.status,
    createdAt: row.created_at,
    moderatedAt: row.moderated_at ?? undefined,
    reports,
  };
}

async function getReports(reviewId: string) {
  const sql = getDatabase();
  const rows = (await sql`
    SELECT
      id, account_id, reason, details,
      created_at::text AS created_at
    FROM abuse_reports
    WHERE review_id = ${reviewId}
    ORDER BY created_at ASC
  `) as DbReportRow[];
  return rows.map((row) => ({
    id: row.id,
    accountId: row.account_id,
    reason: row.reason,
    details: row.details,
    createdAt: row.created_at,
  }));
}

async function getReviewWithReports(id: string) {
  const sql = getDatabase();
  const rows = (await sql`
    SELECT
      id, stay_slug, booking_id, account_id, author_name,
      rating, categories, text, status,
      created_at::text AS created_at,
      moderated_at::text AS moderated_at
    FROM reviews
    WHERE id = ${id}
    LIMIT 1
  `) as DbReviewRow[];
  if (!rows[0]) return undefined;
  return mapReview(rows[0], await getReports(id));
}

export async function createReview(review: Review) {
  const sql = getDatabase();
  const auditEventId = randomUUID();
  const rows = (await sql`
    WITH review_row AS (
      INSERT INTO reviews (
        id, stay_slug, booking_id, account_id, author_name,
        rating, categories, text, status, created_at
      ) VALUES (
        ${review.id}, ${review.staySlug}, ${review.bookingId},
        ${review.accountId}, ${review.authorName}, ${review.rating},
        ${JSON.stringify(review.categories)}::jsonb,
        ${review.text}, ${review.status}, ${review.createdAt}
      )
      RETURNING
        id, stay_slug, booking_id, account_id, author_name,
        rating, categories, text, status, created_at, moderated_at
    ), audit_event AS (
      INSERT INTO audit_events (
        id, actor_type, actor_id, action, entity_type, entity_id, metadata
      )
      SELECT
        ${auditEventId}, 'account', account_id,
        'review.submitted', 'review', id,
        jsonb_build_object('rating', rating, 'status', status)
      FROM review_row
      RETURNING id
    )
    SELECT
      review_row.id, review_row.stay_slug, review_row.booking_id,
      review_row.account_id, review_row.author_name, review_row.rating,
      review_row.categories, review_row.text, review_row.status,
      review_row.created_at::text AS created_at,
      review_row.moderated_at::text AS moderated_at
    FROM review_row
    JOIN audit_event ON TRUE
  `) as DbReviewRow[];
  return rows[0] ? mapReview(rows[0], []) : review;
}

export async function getApprovedReviews(staySlug: string) {
  if (
    !hasDatabaseConnection() &&
    process.env.NEXT_PHASE === "phase-production-build"
  ) {
    return [];
  }

  const sql = getDatabase();
  const rows = (await sql`
    SELECT
      id, stay_slug, booking_id, account_id, author_name,
      rating, categories, text, status,
      created_at::text AS created_at,
      moderated_at::text AS moderated_at
    FROM reviews
    WHERE stay_slug = ${staySlug} AND status = 'approved'
    ORDER BY created_at DESC
  `) as DbReviewRow[];
  return rows.map((row) => mapReview(row, []));
}

export async function getPendingReviews() {
  const sql = getDatabase();
  const rows = (await sql`
    SELECT
      id, stay_slug, booking_id, account_id, author_name,
      rating, categories, text, status,
      created_at::text AS created_at,
      moderated_at::text AS moderated_at
    FROM reviews
    WHERE status = 'pending'
    ORDER BY created_at ASC
  `) as DbReviewRow[];
  return Promise.all(
    rows.map(async (row) => mapReview(row, await getReports(row.id))),
  );
}

export async function getReview(id: string) {
  return getReviewWithReports(id);
}

export async function hasReviewForBooking(bookingId: string) {
  const sql = getDatabase();
  const rows = (await sql`
    SELECT EXISTS(
      SELECT 1 FROM reviews WHERE booking_id = ${bookingId}
    ) AS exists
  `) as { exists: boolean }[];
  return rows[0]?.exists ?? false;
}

export async function moderateReview(id: string, status: ReviewStatus) {
  const sql = getDatabase();
  const auditEventId = randomUUID();
  const rows = (await sql`
    WITH review_row AS (
      UPDATE reviews
      SET status = ${status}, moderated_at = NOW()
      WHERE id = ${id}
      RETURNING
        id, stay_slug, booking_id, account_id, author_name,
        rating, categories, text, status, created_at, moderated_at
    ), audit_event AS (
      INSERT INTO audit_events (
        id, actor_type, action, entity_type, entity_id, metadata
      )
      SELECT
        ${auditEventId}, 'staff', 'review.moderated',
        'review', id,
        jsonb_build_object('status', status)
      FROM review_row
      RETURNING id
    )
    SELECT
      review_row.id, review_row.stay_slug, review_row.booking_id,
      review_row.account_id, review_row.author_name, review_row.rating,
      review_row.categories, review_row.text, review_row.status,
      review_row.created_at::text AS created_at,
      review_row.moderated_at::text AS moderated_at
    FROM review_row
    JOIN audit_event ON TRUE
  `) as DbReviewRow[];
  if (!rows[0]) return undefined;
  return mapReview(rows[0], await getReports(id));
}

export async function reportReview(
  id: string,
  report: Omit<AbuseReport, "id" | "createdAt">,
) {
  const sql = getDatabase();
  const auditEventId = randomUUID();
  await sql`
    WITH new_report AS (
      INSERT INTO abuse_reports (
        id, review_id, account_id, reason, details
      ) VALUES (
        ${randomUUID()}, ${id}, ${report.accountId},
        ${report.reason}, ${report.details}
      )
      ON CONFLICT (review_id, account_id) DO NOTHING
      RETURNING review_id, account_id, reason
    ), audit_event AS (
      INSERT INTO audit_events (
        id, actor_type, actor_id, action, entity_type, entity_id, metadata
      )
      SELECT
        ${auditEventId}, 'account', account_id,
        'review.reported', 'review', review_id,
        jsonb_build_object('reason', reason)
      FROM new_report
      RETURNING id
    )
    SELECT new_report.review_id
    FROM new_report
    JOIN audit_event ON TRUE
  `;
  return getReviewWithReports(id);
}
