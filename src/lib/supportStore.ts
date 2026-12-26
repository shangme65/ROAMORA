import "server-only";

import { randomUUID } from "node:crypto";
import { getDatabase } from "./db";
import type {
  SupportCategory,
  SupportMessage,
  SupportStatus,
  SupportTicket,
  SupportTicketSummary,
} from "../types/support";

type TicketRow = {
  id: string;
  booking_id: string | null;
  category: SupportCategory;
  subject: string;
  status: SupportStatus;
  created_at: string;
  updated_at: string;
  customer_first_name: string | null;
  customer_last_name: string | null;
  customer_email: string | null;
  latest_message_body: string | null;
  latest_message_author_type: SupportMessage["authorType"] | null;
  latest_message_created_at: string | null;
};

type MessageRow = {
  id: string;
  author_type: SupportMessage["authorType"];
  author_name: string;
  body: string;
  created_at: string;
};

function mapSummary(row: TicketRow): SupportTicketSummary {
  return {
    id: row.id,
    bookingId: row.booking_id ?? undefined,
    category: row.category,
    subject: row.subject,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    latestMessage:
      row.latest_message_body !== null &&
      row.latest_message_author_type !== null &&
      row.latest_message_created_at !== null
        ? {
            body: row.latest_message_body,
            authorType: row.latest_message_author_type,
            createdAt: row.latest_message_created_at,
          }
        : undefined,
    customerName:
      row.customer_first_name && row.customer_last_name
        ? `${row.customer_first_name} ${row.customer_last_name}`
        : undefined,
    customerEmail: row.customer_email ?? undefined,
  };
}

function mapMessage(row: MessageRow): SupportMessage {
  return {
    id: row.id,
    authorType: row.author_type,
    authorName: row.author_name,
    body: row.body,
    createdAt: row.created_at,
  };
}

async function loadMessages(ticketId: string) {
  const sql = getDatabase();
  const rows = (await sql`
    SELECT
      id, author_type, author_name, body,
      created_at::text AS created_at
    FROM support_messages
    WHERE ticket_id = ${ticketId}
    ORDER BY created_at ASC, id ASC
  `) as MessageRow[];
  return rows.map(mapMessage);
}

export async function getSupportTicketsForAccount(accountId: string) {
  const sql = getDatabase();
  const rows = (await sql`
    SELECT
      ticket.id, ticket.booking_id, ticket.category, ticket.subject,
      ticket.status, ticket.created_at::text AS created_at,
      ticket.updated_at::text AS updated_at,
      account.first_name AS customer_first_name,
      account.last_name AS customer_last_name,
      account.email AS customer_email,
      latest.body AS latest_message_body,
      latest.author_type AS latest_message_author_type,
      latest.created_at AS latest_message_created_at
    FROM support_tickets AS ticket
    JOIN accounts AS account ON account.id = ticket.account_id
    LEFT JOIN LATERAL (
      SELECT body, author_type, created_at::text AS created_at
      FROM support_messages
      WHERE ticket_id = ticket.id
      ORDER BY created_at DESC, id DESC
      LIMIT 1
    ) AS latest ON TRUE
    WHERE ticket.account_id = ${accountId}
    ORDER BY ticket.updated_at DESC
    LIMIT 50
  `) as TicketRow[];
  return rows.map(mapSummary);
}

export async function getSupportQueue() {
  const sql = getDatabase();
  const rows = (await sql`
    SELECT
      ticket.id, ticket.booking_id, ticket.category, ticket.subject,
      ticket.status, ticket.created_at::text AS created_at,
      ticket.updated_at::text AS updated_at,
      account.first_name AS customer_first_name,
      account.last_name AS customer_last_name,
      account.email AS customer_email,
      latest.body AS latest_message_body,
      latest.author_type AS latest_message_author_type,
      latest.created_at AS latest_message_created_at
    FROM support_tickets AS ticket
    JOIN accounts AS account ON account.id = ticket.account_id
    LEFT JOIN LATERAL (
      SELECT body, author_type, created_at::text AS created_at
      FROM support_messages
      WHERE ticket_id = ticket.id
      ORDER BY created_at DESC, id DESC
      LIMIT 1
    ) AS latest ON TRUE
    ORDER BY
      CASE WHEN ticket.status IN ('resolved', 'closed') THEN 1 ELSE 0 END,
      ticket.updated_at DESC
    LIMIT 100
  `) as TicketRow[];
  return rows.map(mapSummary);
}

async function getTicket(ticketId: string, accountId?: string) {
  const sql = getDatabase();
  const rows = accountId
    ? ((await sql`
        SELECT
          ticket.id, ticket.booking_id, ticket.category, ticket.subject,
          ticket.status, ticket.created_at::text AS created_at,
          ticket.updated_at::text AS updated_at,
          account.first_name AS customer_first_name,
          account.last_name AS customer_last_name,
          account.email AS customer_email,
          latest.body AS latest_message_body,
          latest.author_type AS latest_message_author_type,
          latest.created_at AS latest_message_created_at
        FROM support_tickets AS ticket
        JOIN accounts AS account ON account.id = ticket.account_id
        LEFT JOIN LATERAL (
          SELECT body, author_type, created_at::text AS created_at
          FROM support_messages
          WHERE ticket_id = ticket.id
          ORDER BY created_at DESC, id DESC
          LIMIT 1
        ) AS latest ON TRUE
        WHERE ticket.id = ${ticketId} AND ticket.account_id = ${accountId}
        LIMIT 1
      `) as TicketRow[])
    : ((await sql`
        SELECT
          ticket.id, ticket.booking_id, ticket.category, ticket.subject,
          ticket.status, ticket.created_at::text AS created_at,
          ticket.updated_at::text AS updated_at,
          account.first_name AS customer_first_name,
          account.last_name AS customer_last_name,
          account.email AS customer_email,
          latest.body AS latest_message_body,
          latest.author_type AS latest_message_author_type,
          latest.created_at AS latest_message_created_at
        FROM support_tickets AS ticket
        JOIN accounts AS account ON account.id = ticket.account_id
        LEFT JOIN LATERAL (
          SELECT body, author_type, created_at::text AS created_at
          FROM support_messages
          WHERE ticket_id = ticket.id
          ORDER BY created_at DESC, id DESC
          LIMIT 1
        ) AS latest ON TRUE
        WHERE ticket.id = ${ticketId}
        LIMIT 1
      `) as TicketRow[]);
  if (!rows[0]) return undefined;

  return {
    ...mapSummary(rows[0]),
    messages: await loadMessages(ticketId),
  } satisfies SupportTicket;
}

export function getSupportTicketForAccount(
  ticketId: string,
  accountId: string,
) {
  return getTicket(ticketId, accountId);
}

export function getSupportTicketForStaff(ticketId: string) {
  return getTicket(ticketId);
}

export async function createSupportTicket(input: {
  accountId: string;
  accountName: string;
  bookingId?: string;
  category: SupportCategory;
  subject: string;
  message: string;
}) {
  const sql = getDatabase();
  const ticketId = randomUUID();
  const messageId = randomUUID();
  const auditEventId = randomUUID();
  const rows = (await sql`
    WITH new_ticket AS (
      INSERT INTO support_tickets (
        id, account_id, booking_id, category, subject
      ) VALUES (
        ${ticketId}, ${input.accountId}, ${input.bookingId ?? null},
        ${input.category}, ${input.subject}
      )
      RETURNING id
    ), new_message AS (
      INSERT INTO support_messages (
        id, ticket_id, author_type, author_account_id, author_name, body
      )
      SELECT
        ${messageId}, id, 'traveler', ${input.accountId},
        ${input.accountName}, ${input.message}
      FROM new_ticket
      RETURNING ticket_id
    ), audit_event AS (
      INSERT INTO audit_events (
        id, actor_type, actor_id, action, entity_type, entity_id, metadata
      )
      SELECT
        ${auditEventId}, 'account', ${input.accountId},
        'support.ticket.created', 'support_ticket', ticket_id::text,
        jsonb_build_object('category', ${input.category})
      FROM new_message
      RETURNING id
    )
    SELECT new_ticket.id
    FROM new_ticket
    JOIN new_message ON new_message.ticket_id = new_ticket.id
    JOIN audit_event ON TRUE
  `) as { id: string }[];
  return rows[0]
    ? getSupportTicketForAccount(rows[0].id, input.accountId)
    : undefined;
}

export async function addSupportReplyByAccount(input: {
  ticketId: string;
  accountId: string;
  accountName: string;
  message: string;
}) {
  const sql = getDatabase();
  const messageId = randomUUID();
  const auditEventId = randomUUID();
  const rows = (await sql`
    WITH updated_ticket AS (
      UPDATE support_tickets
      SET status = 'open', updated_at = NOW()
      WHERE id = ${input.ticketId}
        AND account_id = ${input.accountId}
        AND status NOT IN ('resolved', 'closed')
      RETURNING id
    ), new_message AS (
      INSERT INTO support_messages (
        id, ticket_id, author_type, author_account_id, author_name, body
      )
      SELECT
        ${messageId}, id, 'traveler', ${input.accountId},
        ${input.accountName}, ${input.message}
      FROM updated_ticket
      RETURNING ticket_id
    ), audit_event AS (
      INSERT INTO audit_events (
        id, actor_type, actor_id, action, entity_type, entity_id, metadata
      )
      SELECT
        ${auditEventId}, 'account', ${input.accountId},
        'support.ticket.replied', 'support_ticket', ticket_id::text,
        jsonb_build_object('authorType', 'traveler')
      FROM new_message
      RETURNING id
    )
    SELECT new_message.ticket_id
    FROM new_message
    JOIN audit_event ON TRUE
  `) as { ticket_id: string }[];
  return rows[0] !== undefined;
}

export async function updateSupportTicketByStaff(input: {
  ticketId: string;
  status: SupportStatus;
  message?: string;
}) {
  const sql = getDatabase();
  const messageId = randomUUID();
  const auditEventId = randomUUID();
  const rows = (await sql`
    WITH updated_ticket AS (
      UPDATE support_tickets
      SET status = ${input.status}, updated_at = NOW()
      WHERE id = ${input.ticketId}
      RETURNING id
    ), new_message AS (
      INSERT INTO support_messages (
        id, ticket_id, author_type, author_account_id, author_name, body
      )
      SELECT
        ${messageId}, id, 'staff', NULL, 'Roamora Support', ${input.message ?? ""}
      FROM updated_ticket
      WHERE ${input.message !== undefined}
      RETURNING ticket_id
    ), audit_event AS (
      INSERT INTO audit_events (
        id, actor_type, action, entity_type, entity_id, metadata
      )
      SELECT
        ${auditEventId}, 'staff', 'support.ticket.staff_updated',
        'support_ticket', id::text,
        jsonb_build_object(
          'status', ${input.status},
          'replyAdded', ${input.message !== undefined}
        )
      FROM updated_ticket
      RETURNING id
    )
    SELECT updated_ticket.id
    FROM updated_ticket
    JOIN audit_event ON TRUE
  `) as { id: string }[];
  return rows[0] !== undefined;
}
