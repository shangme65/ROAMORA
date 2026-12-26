import "server-only";

import { getDatabase } from "./db";
import type { BookingInput, Booking } from "./bookingStore";

export type StayPaymentBookingInput = BookingInput & {
  nightlyRates?: number[];
};

export type StayPaymentDraftStatus =
  | "pending"
  | "confirmed"
  | "cancelled"
  | "refunded"
  | "blocked";

export type StayPaymentDraft = {
  id: string;
  requestId: string;
  requestHash: string;
  paymentIntentId?: string;
  bookingInput?: StayPaymentBookingInput;
  amountMinor: number;
  currency: Booking["currency"];
  reviewRequired: boolean;
  status: StayPaymentDraftStatus;
};

type StayPaymentDraftRow = {
  id: string;
  request_id: string;
  request_hash: string;
  payment_intent_id: string | null;
  booking_input: StayPaymentBookingInput | null;
  amount_minor: number;
  currency: Booking["currency"];
  review_required: boolean;
  status: StayPaymentDraftStatus;
};

export class StayPaymentDraftConflictError extends Error {
  constructor() {
    super("This checkout request has already been used with different details.");
    this.name = "StayPaymentDraftConflictError";
  }
}

function mapDraft(row: StayPaymentDraftRow): StayPaymentDraft {
  return {
    id: row.id,
    requestId: row.request_id,
    requestHash: row.request_hash,
    paymentIntentId: row.payment_intent_id ?? undefined,
    bookingInput: row.booking_input ?? undefined,
    amountMinor: row.amount_minor,
    currency: row.currency,
    reviewRequired: row.review_required,
    status: row.status,
  };
}

export async function getStayPaymentDraftByRequestId(requestId: string) {
  const sql = getDatabase();
  const rows = (await sql`
    SELECT
      id, request_id, request_hash, payment_intent_id, booking_input,
      amount_minor, currency, review_required, status
    FROM stay_payment_drafts
    WHERE request_id = ${requestId}
    LIMIT 1
  `) as StayPaymentDraftRow[];
  return rows[0] ? mapDraft(rows[0]) : undefined;
}

export async function getStayPaymentDraftById(id: string) {
  const sql = getDatabase();
  const rows = (await sql`
    SELECT
      id, request_id, request_hash, payment_intent_id, booking_input,
      amount_minor, currency, review_required, status
    FROM stay_payment_drafts
    WHERE id = ${id}
    LIMIT 1
  `) as StayPaymentDraftRow[];
  return rows[0] ? mapDraft(rows[0]) : undefined;
}

export async function getStayPaymentDraftByIntent(paymentIntentId: string) {
  const sql = getDatabase();
  const rows = (await sql`
    SELECT
      id, request_id, request_hash, payment_intent_id, booking_input,
      amount_minor, currency, review_required, status
    FROM stay_payment_drafts
    WHERE payment_intent_id = ${paymentIntentId}
    LIMIT 1
  `) as StayPaymentDraftRow[];
  return rows[0] ? mapDraft(rows[0]) : undefined;
}

export async function createStayPaymentDraft(input: {
  id: string;
  requestId: string;
  requestHash: string;
  bookingInput?: StayPaymentBookingInput;
  amountMinor: number;
  currency: Booking["currency"];
  reviewRequired: boolean;
  status: StayPaymentDraftStatus;
}) {
  const sql = getDatabase();
  const rows = (await sql`
    INSERT INTO stay_payment_drafts (
      id, request_id, request_hash, booking_input, amount_minor,
      currency, review_required, status
    ) VALUES (
      ${input.id}, ${input.requestId}, ${input.requestHash},
      ${input.bookingInput ? JSON.stringify(input.bookingInput) : null}::jsonb,
      ${input.amountMinor}, ${input.currency}, ${input.reviewRequired},
      ${input.status}
    )
    ON CONFLICT (request_id) DO NOTHING
    RETURNING
      id, request_id, request_hash, payment_intent_id, booking_input,
      amount_minor, currency, review_required, status
  `) as StayPaymentDraftRow[];
  if (rows[0]) {
    return { draft: mapDraft(rows[0]), created: true };
  }

  const existing = await getStayPaymentDraftByRequestId(input.requestId);
  if (!existing) {
    throw new Error("The stay payment draft could not be loaded after creation.");
  }
  if (existing.requestHash !== input.requestHash) {
    throw new StayPaymentDraftConflictError();
  }
  return { draft: existing, created: false };
}

export async function setStayPaymentIntent(
  draftId: string,
  paymentIntentId: string,
) {
  const sql = getDatabase();
  const rows = (await sql`
    UPDATE stay_payment_drafts
    SET payment_intent_id = ${paymentIntentId}, updated_at = NOW()
    WHERE id = ${draftId}
      AND (payment_intent_id IS NULL OR payment_intent_id = ${paymentIntentId})
    RETURNING id
  `) as { id: string }[];
  if (!rows[0]) {
    throw new Error("The Stripe payment could not be linked to its booking.");
  }
}

export async function finishStayPaymentDraft(
  draftId: string,
  status: Exclude<StayPaymentDraftStatus, "pending">,
) {
  const sql = getDatabase();
  await sql`
    UPDATE stay_payment_drafts
    SET status = ${status}, booking_input = NULL, updated_at = NOW()
    WHERE id = ${draftId}
      AND status NOT IN ('confirmed', 'refunded')
  `;
}
