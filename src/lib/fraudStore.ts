import "server-only";

import { randomUUID } from "node:crypto";
import { getDatabase } from "./db";
import {
  FraudDecision,
  FraudSignal,
  FraudStatus,
} from "../types/trust";

type DbFraudRow = {
  id: string;
  booking_id: string | null;
  account_id: string | null;
  score: number;
  level: FraudSignal["level"];
  reasons: string[];
  decision: FraudDecision;
  status: FraudStatus;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
  reviewed_at: string | null;
};

function mapFraud(row: DbFraudRow): FraudSignal {
  return {
    id: row.id,
    bookingId: row.booking_id ?? undefined,
    accountId: row.account_id ?? undefined,
    score: row.score,
    level: row.level,
    reasons: row.reasons,
    decision: row.decision,
    status: row.status,
    ipAddress: row.ip_address ?? undefined,
    userAgent: row.user_agent ?? undefined,
    createdAt: row.created_at,
    reviewedAt: row.reviewed_at ?? undefined,
  };
}

export async function createFraudSignal(input: {
  bookingId: string;
  accountId?: string;
  score: number;
  level: FraudSignal["level"];
  reasons: string[];
  decision: FraudDecision;
  ipAddress?: string;
  userAgent?: string;
}) {
  const sql = getDatabase();
  const id = randomUUID();
  const status: FraudStatus =
    input.decision === "allow" ? "resolved" : "pending";
  const auditEventId = randomUUID();
  const rows = (await sql`
    WITH fraud_row AS (
      INSERT INTO fraud_signals (
        id, booking_id, account_id, score, level, reasons,
        decision, status, ip_address, user_agent
      ) VALUES (
        ${id}, ${input.bookingId}, ${input.accountId ?? null},
        ${input.score}, ${input.level}, ${JSON.stringify(input.reasons)}::jsonb,
        ${input.decision}, ${status}, ${input.ipAddress ?? null},
        ${input.userAgent ?? null}
      )
      RETURNING
        id, booking_id, account_id, score, level, reasons,
        decision, status, ip_address, user_agent, created_at, reviewed_at
    ), audit_event AS (
      INSERT INTO audit_events (
        id, actor_type, actor_id, action, entity_type, entity_id, metadata
      )
      SELECT
        ${auditEventId},
        CASE WHEN account_id IS NULL THEN 'anonymous' ELSE 'account' END,
        account_id, 'fraud.signal.created', 'fraud_signal', id::text,
        jsonb_build_object(
          'score', score,
          'level', level,
          'decision', decision
        )
      FROM fraud_row
      RETURNING id
    )
    SELECT
      fraud_row.id, fraud_row.booking_id, fraud_row.account_id,
      fraud_row.score, fraud_row.level, fraud_row.reasons,
      fraud_row.decision, fraud_row.status, fraud_row.ip_address,
      fraud_row.user_agent,
      fraud_row.created_at::text AS created_at,
      fraud_row.reviewed_at::text AS reviewed_at
    FROM fraud_row
    JOIN audit_event ON TRUE
  `) as DbFraudRow[];
  return rows[0] ? mapFraud(rows[0]) : undefined;
}

export async function getPendingFraudSignals() {
  const sql = getDatabase();
  const rows = (await sql`
    SELECT
      id, booking_id, account_id, score, level, reasons,
      decision, status, ip_address, user_agent,
      created_at::text AS created_at, reviewed_at::text AS reviewed_at
    FROM fraud_signals
    WHERE status = 'pending'
    ORDER BY score DESC, created_at ASC
  `) as DbFraudRow[];
  return rows.map(mapFraud);
}

export async function reviewFraudSignal(
  id: string,
  status: Exclude<FraudStatus, "pending">,
  decision: FraudDecision,
) {
  const sql = getDatabase();
  const auditEventId = randomUUID();
  const rows = (await sql`
    WITH fraud_row AS (
      UPDATE fraud_signals
      SET status = ${status}, decision = ${decision}, reviewed_at = NOW()
      WHERE id = ${id} AND status = 'pending'
      RETURNING
        id, booking_id, account_id, score, level, reasons,
        decision, status, ip_address, user_agent, created_at, reviewed_at
    ), audit_event AS (
      INSERT INTO audit_events (
        id, actor_type, action, entity_type, entity_id, metadata
      )
      SELECT
        ${auditEventId}, 'staff', 'fraud.signal.reviewed',
        'fraud_signal', id::text,
        jsonb_build_object('status', status, 'decision', decision)
      FROM fraud_row
      RETURNING id
    )
    SELECT
      fraud_row.id, fraud_row.booking_id, fraud_row.account_id,
      fraud_row.score, fraud_row.level, fraud_row.reasons,
      fraud_row.decision, fraud_row.status, fraud_row.ip_address,
      fraud_row.user_agent,
      fraud_row.created_at::text AS created_at,
      fraud_row.reviewed_at::text AS reviewed_at
    FROM fraud_row
    JOIN audit_event ON TRUE
  `) as DbFraudRow[];
  return rows[0] ? mapFraud(rows[0]) : undefined;
}
