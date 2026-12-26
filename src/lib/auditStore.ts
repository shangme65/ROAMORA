import "server-only";

import { getDatabase } from "./db";
import type { AuditActorType, AuditEvent } from "../types/audit";

type AuditEventRow = {
  id: string;
  actor_type: AuditActorType;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  metadata: Record<string, unknown>;
  created_at: string;
};

function mapAuditEvent(row: AuditEventRow): AuditEvent {
  return {
    id: row.id,
    actorType: row.actor_type,
    actorId: row.actor_id ?? undefined,
    action: row.action,
    entityType: row.entity_type,
    entityId: row.entity_id,
    metadata: row.metadata ?? {},
    createdAt: row.created_at,
  };
}

export async function getRecentAuditEvents(limit = 100) {
  const sql = getDatabase();
  const rows = (await sql`
    SELECT
      id, actor_type, actor_id, action, entity_type, entity_id,
      metadata, created_at::text AS created_at
    FROM audit_events
    ORDER BY created_at DESC, id DESC
    LIMIT ${Math.min(Math.max(Math.floor(limit), 1), 200)}
  `) as AuditEventRow[];
  return rows.map(mapAuditEvent);
}
