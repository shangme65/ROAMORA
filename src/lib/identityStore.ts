import "server-only";

import { randomUUID } from "node:crypto";
import { getDatabase } from "./db";
import { IdentityStatus, IdentityVerification } from "../types/trust";

type DbIdentityRow = {
  account_id: string;
  document_type: string;
  country_code: string;
  document_last_four: string;
  status: IdentityStatus;
  submitted_at: string;
  reviewed_at: string | null;
  reviewer_notes: string | null;
};

function mapIdentity(row: DbIdentityRow): IdentityVerification {
  return {
    accountId: row.account_id,
    documentType: row.document_type,
    countryCode: row.country_code,
    documentLastFour: row.document_last_four,
    status: row.status,
    submittedAt: row.submitted_at,
    reviewedAt: row.reviewed_at ?? undefined,
    reviewerNotes: row.reviewer_notes ?? undefined,
  };
}

export async function requestIdentityVerification(input: {
  accountId: string;
  documentType: string;
  countryCode: string;
  documentLastFour: string;
}) {
  const sql = getDatabase();
  const auditEventId = randomUUID();
  const rows = (await sql`
    WITH identity_row AS (
      INSERT INTO identity_verifications (
        account_id, document_type, country_code, document_last_four, status
      ) VALUES (
        ${input.accountId}, ${input.documentType}, ${input.countryCode},
        ${input.documentLastFour}, 'pending'
      )
      ON CONFLICT (account_id) DO UPDATE SET
        document_type = EXCLUDED.document_type,
        country_code = EXCLUDED.country_code,
        document_last_four = EXCLUDED.document_last_four,
        status = 'pending',
        submitted_at = NOW(),
        reviewed_at = NULL,
        reviewer_notes = NULL
      RETURNING
        account_id, document_type, country_code, document_last_four,
        status, submitted_at, reviewed_at, reviewer_notes
    ), audit_event AS (
      INSERT INTO audit_events (
        id, actor_type, actor_id, action, entity_type, entity_id, metadata
      )
      SELECT
        ${auditEventId}, 'account', account_id,
        'identity.verification.submitted', 'identity_verification',
        account_id::text, jsonb_build_object('status', status)
      FROM identity_row
      RETURNING id
    )
    SELECT
      identity_row.account_id, identity_row.document_type,
      identity_row.country_code, identity_row.document_last_four,
      identity_row.status, identity_row.submitted_at::text AS submitted_at,
      identity_row.reviewed_at::text AS reviewed_at,
      identity_row.reviewer_notes
    FROM identity_row
    JOIN audit_event ON TRUE
  `) as DbIdentityRow[];
  return rows[0] ? mapIdentity(rows[0]) : undefined;
}

export async function getIdentityVerification(accountId: string) {
  const sql = getDatabase();
  const rows = (await sql`
    SELECT
      account_id, document_type, country_code, document_last_four,
      status, submitted_at::text AS submitted_at,
      reviewed_at::text AS reviewed_at, reviewer_notes
    FROM identity_verifications
    WHERE account_id = ${accountId}
    LIMIT 1
  `) as DbIdentityRow[];
  return rows[0] ? mapIdentity(rows[0]) : undefined;
}

export async function getPendingIdentityVerifications() {
  const sql = getDatabase();
  const rows = (await sql`
    SELECT
      account_id, document_type, country_code, document_last_four,
      status, submitted_at::text AS submitted_at,
      reviewed_at::text AS reviewed_at, reviewer_notes
    FROM identity_verifications
    WHERE status = 'pending'
    ORDER BY submitted_at ASC
  `) as DbIdentityRow[];
  return rows.map(mapIdentity);
}

export async function reviewIdentityVerification(
  accountId: string,
  status: Exclude<IdentityStatus, "pending">,
  notes: string,
) {
  const sql = getDatabase();
  const auditEventId = randomUUID();
  const rows = (await sql`
    WITH identity_row AS (
      UPDATE identity_verifications
      SET status = ${status}, reviewed_at = NOW(), reviewer_notes = ${notes}
      WHERE account_id = ${accountId} AND status = 'pending'
      RETURNING
        account_id, document_type, country_code, document_last_four,
        status, submitted_at, reviewed_at, reviewer_notes
    ), audit_event AS (
      INSERT INTO audit_events (
        id, actor_type, action, entity_type, entity_id, metadata
      )
      SELECT
        ${auditEventId}, 'staff', 'identity.verification.reviewed',
        'identity_verification', account_id::text,
        jsonb_build_object('status', status)
      FROM identity_row
      RETURNING id
    )
    SELECT
      identity_row.account_id, identity_row.document_type,
      identity_row.country_code, identity_row.document_last_four,
      identity_row.status, identity_row.submitted_at::text AS submitted_at,
      identity_row.reviewed_at::text AS reviewed_at,
      identity_row.reviewer_notes
    FROM identity_row
    JOIN audit_event ON TRUE
  `) as DbIdentityRow[];
  return rows[0] ? mapIdentity(rows[0]) : undefined;
}
