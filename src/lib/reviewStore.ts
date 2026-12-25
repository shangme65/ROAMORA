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
  const rows = (await sql`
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
      rating, categories, text, status,
      created_at::text AS created_at,
      moderated_at::text AS moderated_at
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
  const rows = (await sql`
    UPDATE reviews
    SET status = ${status}, moderated_at = NOW()
    WHERE id = ${id}
    RETURNING
      id, stay_slug, booking_id, account_id, author_name,
      rating, categories, text, status,
      created_at::text AS created_at,
      moderated_at::text AS moderated_at
  `) as DbReviewRow[];
  if (!rows[0]) return undefined;
  return mapReview(rows[0], await getReports(id));
}

export async function reportReview(
  id: string,
  report: Omit<AbuseReport, "id" | "createdAt">,
) {
  const sql = getDatabase();
  await sql`
    INSERT INTO abuse_reports (
      id, review_id, account_id, reason, details
    ) VALUES (
      ${randomUUID()}, ${id}, ${report.accountId},
      ${report.reason}, ${report.details}
    )
    ON CONFLICT (review_id, account_id) DO NOTHING
  `;
  return getReviewWithReports(id);
}
