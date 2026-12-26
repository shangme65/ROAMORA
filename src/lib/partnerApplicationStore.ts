import "server-only";

import { randomUUID } from "node:crypto";
import { getDatabase } from "./db";
import type {
  PartnerApplication,
  PartnerApplicationReviewItem,
  PartnerApplicationStatus,
} from "../types/partners";
import type { PartnerApplicationInput } from "./partnerValidation";

type ApplicationRow = {
  id: string;
  property_name: string;
  property_type: PartnerApplication["propertyType"];
  location: string;
  room_count: number;
  website_url: string | null;
  description: string;
  contact_phone: string;
  status: PartnerApplicationStatus;
  created_at: string;
  reviewed_at: string | null;
  reviewer_notes: string | null;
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
    roomCount: row.room_count,
    websiteUrl: row.website_url ?? undefined,
    description: row.description,
    contactPhone: row.contact_phone,
    status: row.status,
    createdAt: row.created_at,
    reviewedAt: row.reviewed_at ?? undefined,
    reviewerNotes: row.reviewer_notes ?? undefined,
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
      id, property_name, property_type, location, room_count, website_url,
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
        id, account_id, property_name, property_type, location, room_count,
        website_url, description, contact_phone, ownership_confirmed_at
      ) VALUES (
        ${applicationId}, ${input.accountId}, ${input.application.propertyName},
        ${input.application.propertyType}, ${input.application.location},
        ${input.application.roomCount}, ${input.application.websiteUrl ?? null},
        ${input.application.description}, ${input.application.contactPhone},
        NOW()
      )
      ON CONFLICT DO NOTHING
      RETURNING
        id, property_name, property_type, location, room_count, website_url,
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
          'location', location
        )
      FROM new_application
      RETURNING id
    )
    SELECT
      new_application.id, new_application.property_name,
      new_application.property_type, new_application.location,
      new_application.room_count, new_application.website_url,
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
      id, property_name, property_type, location, room_count, website_url,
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
      application.location, application.room_count, application.website_url,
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
      application.location, application.room_count, application.website_url,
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
}) {
  const sql = getDatabase();
  const auditEventId = randomUUID();
  const rows = (await sql`
    WITH reviewed_application AS (
      UPDATE property_applications
      SET
        status = ${input.status},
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
